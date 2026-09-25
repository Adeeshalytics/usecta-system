"""Tender item list import from CSV or Excel.

Expected columns (headings are matched loosely, extra columns are ignored):
    Item Number, Item, Quantity            (Item is required)
    Specification, Bid Bond, Tender Sample (optional)

parse() reads and checks a file without saving anything (the preview);
apply() imports it: new item numbers are added, existing ones updated.
"""
import csv
import io
import re

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.price import TenderItem
from app.models.tender import Tender
from app.schemas.workspace import ImportPreview, ImportRow
from app.services.entities import resolve_item
from app.services.fuzzy_matcher import find_best_item_match

# Checked in this order, so the more specific headings are claimed first.
_COLUMNS = (
    ("item_number", ("item number", "item no", "itemno", "no", "number", "s no", "s n", "sno", "sr no", "#")),
    ("bid_bond", ("bid bond", "bid security", "security", "bond")),
    ("tender_sample", ("sample",)),
    ("specification", ("spec",)),
    ("quantity", ("quantity", "qty")),
    ("unit", ("unit", "uom")),
    ("item", ("item", "item name", "description", "product", "name")),
)
# Contains-matching is used for these; the rest must match the whole heading.
_CONTAINS = {"bid_bond", "tender_sample", "specification", "quantity", "item"}
_NO_SAMPLE = {"", "-", "--", "no", "none", "nil", "n/a", "na", "not required"}
MAX_BYTES = 5 * 1024 * 1024


def _norm(h: str) -> str:
    return re.sub(r"[^a-z0-9#]+", " ", str(h).lower()).strip()


def match_columns(headers: list[str]) -> dict[str, str]:
    """{field: original heading}. Each heading is used once."""
    out: dict[str, str] = {}
    used: set[str] = set()
    for field, keys in _COLUMNS:
        for h in headers:
            if h in used:
                continue
            n = _norm(h)
            if n in keys or (field in _CONTAINS and any(k in n for k in keys if len(k) > 2)):
                out[field] = h
                used.add(h)
                break
    return out


def read_table(filename: str, content: bytes) -> tuple[list[str], list[dict]]:
    name = (filename or "").lower()
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than 5 MB")
    if name.endswith(".csv"):
        for enc in ("utf-8-sig", "cp1252"):
            try:
                text = content.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        reader = csv.DictReader(io.StringIO(text))
        headers = [h for h in (reader.fieldnames or []) if h is not None]
        rows = [{k: v for k, v in r.items() if k is not None} for r in reader]
        return headers, rows
    if name.endswith((".xlsx", ".xls")):
        import pandas as pd

        try:
            df = pd.read_excel(io.BytesIO(content), dtype=str)
        except Exception:
            raise HTTPException(status_code=400, detail="Could not read this Excel file")
        df = df.where(df.notna(), None)
        return [str(c) for c in df.columns], [{str(k): v for k, v in r.items()} for r in df.to_dict("records")]
    raise HTTPException(status_code=400, detail="Upload a CSV or Excel (.xlsx) file")


def _text(v) -> str:
    return re.sub(r"[ \t]+", " ", str(v)).strip() if v is not None else ""


def parse_quantity(s: str) -> tuple[float | None, str | None]:
    """'1,000kg' -> (1000.0, 'kg'); '2500' -> (2500.0, None)."""
    m = re.match(r"\s*([\d,]*\.?\d+)\s*([a-zA-Z]+)?", s or "")
    if not m:
        return None, None
    return float(m.group(1).replace(",", "")), (m.group(2) or "").lower() or None


def parse_amount(s: str) -> float | None:
    """'SL Rs. 450,000.00' / 'LKR 20,000' / '5000' -> float."""
    m = re.search(r"\d[\d,]*(?:\.\d+)?", s or "")
    return float(m.group(0).replace(",", "")) if m else None


def parse(db: Session, tender: Tender, filename: str, content: bytes) -> ImportPreview:
    headers, raw_rows = read_table(filename, content)
    cols = match_columns(headers)
    uses_bonds = (tender.tender_type or "spmc") == "spmc"
    if not uses_bonds:
        cols.pop("bid_bond", None)  # private tenders have no bid bonds
    if "item" not in cols:
        raise HTTPException(status_code=422,
                            detail=f"No item column found. Headings in the file: {', '.join(headers) or 'none'}")
    existing = {ti.item_number for ti in db.query(TenderItem).filter(TenderItem.tender_id == tender.id)}
    get = lambda r, f: _text(r.get(cols[f])) if f in cols else ""  # noqa: E731

    rows: list[ImportRow] = []
    seen: set[int] = set()
    for i, r in enumerate(raw_rows, start=1):
        name = get(r, "item")
        if not name:
            continue  # blank line
        warnings = []
        number = None
        if (raw_no := get(r, "item_number")):
            m = re.search(r"\d+", raw_no)
            number = int(m.group(0)) if m else None
            if number is None:
                warnings.append(f"Item number '{raw_no}' is not a number")
        if number is None:
            number = max(seen | existing | {0}) + 1  # next free number
        if number in seen:
            warnings.append(f"Item number {number} appears twice in the file")
        seen.add(number)

        qty, unit = parse_quantity(get(r, "quantity"))
        if get(r, "quantity") and qty is None:
            warnings.append(f"Quantity '{get(r, 'quantity')}' is not a number")
        unit = get(r, "unit") or unit or "kg"

        bond = None
        if (raw_bond := get(r, "bid_bond")):
            bond = parse_amount(raw_bond)
            if bond is None:
                warnings.append(f"Bid bond '{raw_bond}' is not an amount")
        sample = get(r, "tender_sample")
        if sample.lower() in _NO_SAMPLE:
            sample = ""
        match = find_best_item_match(name, db, threshold=80)
        rows.append(ImportRow(
            row=i, item_number=number, item=name, quantity=qty, unit=unit,
            specification=get(r, "specification").replace("\r\n", "\n") or None,
            tender_sample=sample or None, bid_bond=bond,
            matched_item=match["canonical_name"] if match else None,
            action="update" if number in existing else "add", warnings=warnings,
        ))
    if not rows:
        raise HTTPException(status_code=422, detail="The file has no item rows")
    return ImportPreview(
        columns=cols, ignored_columns=[h for h in headers if h not in cols.values()], rows=rows,
        adds=sum(r.action == "add" for r in rows), updates=sum(r.action == "update" for r in rows),
        with_bid_bond=sum(r.bid_bond is not None for r in rows),
        with_sample=sum(r.tender_sample is not None for r in rows),
        warnings=sum(len(r.warnings) for r in rows), uses_bid_bonds=uses_bonds,
    )


def full_specification(row: ImportRow) -> str | None:
    """What suppliers read: the specification, plus the tender sample line."""
    parts = [p for p in (row.specification, f"Tender sample required: {row.tender_sample}"
                         if row.tender_sample else None) if p]
    return "\n".join(parts) or None


def apply(db: Session, tender: Tender, preview: ImportPreview) -> ImportPreview:
    by_number = {ti.item_number: ti for ti in db.query(TenderItem).filter(TenderItem.tender_id == tender.id)}
    for r in preview.rows:
        ti = by_number.get(r.item_number)
        if ti is None:
            item, _ = resolve_item(db, r.item, unit=r.unit, source=tender.reference)
            ti = TenderItem(tender_id=tender.id, item_id=item.id if item else None, item_number=r.item_number)
            db.add(ti)
            by_number[r.item_number] = ti
        elif ti.raw_item_name != r.item:
            item, _ = resolve_item(db, r.item, unit=r.unit, source=tender.reference)
            ti.item_id = item.id if item else ti.item_id
        # Empty cells leave what is already there (e.g. a bid bond typed in earlier).
        ti.raw_item_name = r.item
        if r.quantity is not None:
            ti.quantity, ti.unit = r.quantity, r.unit
        elif ti.unit is None:
            ti.unit = r.unit
        if (spec := full_specification(r)):
            ti.specification = spec
        if r.bid_bond is not None:
            ti.bid_security_amount = r.bid_bond
    db.commit()
    return preview
