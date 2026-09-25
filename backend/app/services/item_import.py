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
import zipfile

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
    ("specification", ("spec", "grade")),
    ("quantity", ("quantity", "qty")),
    ("target_price", ("target price", "target", "unit price", "price", "rate")),  # buyer lists
    ("unit", ("unit", "uom")),
    ("item", ("item", "item name", "description", "product", "name")),
)
# Contains-matching is used for these; the rest must match the whole heading.
_CONTAINS = {"bid_bond", "tender_sample", "specification", "quantity", "target_price", "item"}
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


# ---------------------------------------------------------------- buyer lists
# Buyers may upload any list: Excel / CSV, or a Word / PDF document with a table
# (or just lines like "Paracetamol BP 500 kg"). The result fills the request
# form for the buyer to check; nothing is saved.
_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_LINE = re.compile(
    r"^\s*(?:\d+[.)]\s*)?(?P<name>[A-Za-z].*?)[\s,:;\u2013-]+(?P<qty>\d[\d,]*(?:\.\d+)?)\s*"
    r"(?P<unit>kgs?|g|gm|l|ltrs?|litres?|liters?|units?|mt|tons?)\b",
    re.IGNORECASE,
)


def _docx(content: bytes) -> tuple[list[list[list[str]]], list[str]]:
    """(tables as rows of cell texts, paragraph lines) from a .docx."""
    import xml.etree.ElementTree as ET

    root = ET.fromstring(zipfile.ZipFile(io.BytesIO(content)).read("word/document.xml"))
    text = lambda el: "\n".join("".join(t.text or "" for t in p.iter(f"{_W}t")) for p in el.iter(f"{_W}p")).strip()  # noqa: E731
    tables = [[[text(tc) for tc in tr.findall(f"{_W}tc")] for tr in tbl.iter(f"{_W}tr")] for tbl in root.iter(f"{_W}tbl")]
    lines = [text(p) for p in root.iter(f"{_W}p")]
    return tables, [ln for ln in lines if ln]


def _pdf(content: bytes) -> tuple[list[list[list[str]]], list[str]]:
    import pdfplumber

    tables, lines = [], []
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for page in pdf.pages:
            for t in page.extract_tables() or []:
                tables.append([[(c or "").strip() for c in row] for row in t])
            lines += [ln for ln in (page.extract_text() or "").splitlines() if ln.strip()]
    return tables, lines


def _table_rows(tables) -> tuple[list[str], list[dict]] | None:
    """The first table whose header row has an item column, as (headers, rows)."""
    for t in tables:
        for i, header in enumerate(t[:3]):  # the header may follow a title row
            if "item" in match_columns([h for h in header if h]):
                headers = [h or f"col{j}" for j, h in enumerate(header)]
                return headers, [dict(zip(headers, row)) for row in t[i + 1:]]
    return None


def buyer_items(filename: str, content: bytes) -> dict:
    """{items: [{item_name, quantity, unit, target_price, specification}], columns, warnings}."""
    name = (filename or "").lower()
    if len(content) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than 5 MB")
    lines: list[str] = []
    if name.endswith((".csv", ".xlsx", ".xls")):
        headers, rows = read_table(filename, content)
    elif name.endswith(".docx") or name.endswith(".pdf"):
        try:
            tables, lines = _docx(content) if name.endswith(".docx") else _pdf(content)
        except Exception:
            raise HTTPException(status_code=400, detail="Could not read this file")
        found = _table_rows(tables)
        headers, rows = found if found else ([], [])
    else:
        raise HTTPException(status_code=400, detail="Upload an Excel, CSV, Word (.docx) or PDF file")

    cols = match_columns(headers) if headers else {}
    get = lambda r, f: _text(r.get(cols[f])) if f in cols else ""  # noqa: E731
    items, warnings = [], []
    if "item" in cols:
        for r in rows:
            item = get(r, "item")
            if not item:
                continue
            qty, unit = parse_quantity(get(r, "quantity"))
            price = parse_amount(get(r, "target_price")) if get(r, "target_price") else None
            items.append({"item_name": item[:500], "quantity": qty, "unit": get(r, "unit") or unit or "kg",
                          "target_price": price, "specification": get(r, "specification") or None})
    else:  # no table: lines like "Paracetamol BP 500 kg"
        for ln in lines:
            m = _LINE.match(ln)
            if m:
                unit = m.group("unit").lower().rstrip("s").replace("ltr", "L").replace("litre", "L").replace("liter", "L")
                items.append({"item_name": m.group("name").strip(" .:-")[:500],
                              "quantity": float(m.group("qty").replace(",", "")),
                              "unit": {"gm": "g", "l": "L", "unit": "units"}.get(unit, unit), "target_price": None,
                              "specification": None})
    if not items:
        raise HTTPException(status_code=422, detail="No item list found in this file. Please type the items instead.")
    missing = sum(1 for i in items if i["quantity"] is None)
    if missing:
        warnings.append(f"{missing} item(s) have no quantity: please fill it in.")
    return {"items": items[:100], "columns": cols, "warnings": warnings}
