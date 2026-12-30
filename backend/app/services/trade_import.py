"""Read shipment exports and preserve a source reference for each imported row."""
import hashlib
import io
import json
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from zipfile import ZipFile

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models.trade import TradeImport, TradeSourceRow

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 10_000
COLUMNS = {
    "date": "Date",
    "hs_code": "HS Code",
    "hs_description": "HS Product Description",
    "product": "Product Description",
    "buyer": "Buyer Name",
    "supplier": "Supplier Name",
    "std_quantity": "Std. Quantity",
    "std_unit": "Std. Unit",
    "std_rate_usd": "Std. Unit Rate $",
    "quantity": "Quantity",
    "unit": "Unit",
    "rate_usd": "Unit Rate $",
    "value_usd": "Value $",
    "fob_lkr": "FOB Value LKR",
    "value_fc": "Value FC",
    "currency": "Value FC Currency",
    "origin": "Country of Origin",
    "net_weight": "Net Weight",
    "gross_weight": "Gross Weight",
    "buyer_address": "Buyer Address",
    "supplier_address": "Supplier address",
    "mode": "Shipment Mode",
    "vessel": "Vessel Flight",
}
AMOUNTS = {
    "std_quantity", "std_rate_usd", "quantity", "rate_usd", "value_usd",
    "fob_lkr", "value_fc", "net_weight", "gross_weight",
    "cif_lkr",
}
REQUIRED_COLUMNS = {"date", "hs_code", "product", "buyer", "supplier", "value_usd"}


@dataclass
class Workbook:
    filename: str
    digest: str
    rows: list[TradeSourceRow]
    issues: list[str]
    issue_count: int
    identical_rows: int


def _text(value) -> str:
    return "" if value is None else str(value).strip()


def _field(key: str, value) -> str | None:
    text = _text(value)
    if not text:
        if key in {"date", "product"}:
            raise ValueError(f"{COLUMNS[key]} is required")
        return None
    if key == "date":
        if isinstance(value, datetime):
            return value.date().isoformat()
        try:
            return date.fromisoformat(text).isoformat()
        except ValueError:
            raise ValueError("Date must be an Excel date or YYYY-MM-DD") from None
    if key in AMOUNTS:
        try:
            number = Decimal(text.replace(",", ""))
            if not number.is_finite() or (number != 0 and not -15 <= number.adjusted() <= 18):
                raise InvalidOperation
            return "0" if number == 0 else format(number.normalize(), "f")
        except InvalidOperation:
            label = COLUMNS.get(key, "CIF Value LKR")
            raise ValueError(f"{label} has an invalid number") from None
    return text


def parse_workbook(filename: str, content: bytes) -> Workbook:
    from openpyxl import load_workbook  # here, not at start-up: it is about 14 MB per worker

    filename = filename.replace("\\", "/").rsplit("/", 1)[-1]
    if not filename.lower().endswith(".xlsx") or len(filename) > 255:
        raise HTTPException(400, "Choose an Excel (.xlsx) file with a name up to 255 characters")
    if len(content) > MAX_BYTES:
        raise HTTPException(413, f"{filename} exceeds the 5 MB limit")

    digest = hashlib.sha256(content).hexdigest()
    result = Workbook(filename, digest, [], [], 0, 0)
    try:
        with ZipFile(io.BytesIO(content)) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > 50 * 1024 * 1024:
                raise HTTPException(413, f"{filename} exceeds the expanded workbook size limit")
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True, keep_links=False)
        try:
            sheet = workbook["Shipments"] if "Shipments" in workbook.sheetnames else workbook.active
            if sheet is None or (sheet.title != "Shipments" and len(workbook.sheetnames) != 1):
                raise HTTPException(422, f"{filename} needs a Shipments worksheet")
            sheet.reset_dimensions()
            headers = {label.casefold(): key for key, label in COLUMNS.items()}
            headers.update({"cif value lkr": "cif_lkr"})
            positions = None
            cif = False
            seen = Counter()
            for line, cells in enumerate(sheet.iter_rows(max_col=80, values_only=True), start=1):
                if line > MAX_ROWS + 20:
                    raise HTTPException(413, f"{filename} exceeds the worksheet row limit")
                if not any(value is not None for value in cells):
                    continue
                if positions is None:
                    candidates = {
                        headers[label]: i for i, cell in enumerate(cells)
                        if (label := _text(cell).casefold()) in headers
                    }
                    if "value_usd" not in candidates:
                        labels = {_text(cell).casefold(): i for i, cell in enumerate(cells)}
                        if "cif value $" in labels:
                            candidates["value_usd"] = labels["cif value $"]
                            if "cif value fc" in labels:
                                candidates["value_fc"] = labels["cif value fc"]
                            if "currency" in labels:
                                candidates["currency"] = labels["currency"]
                    if REQUIRED_COLUMNS <= candidates.keys():
                        positions = candidates
                        cif = _text(cells[positions["value_usd"]]).casefold() == "cif value $"
                    elif line >= 20:
                        break
                    continue
                if _text(cells[positions["date"]]).casefold() == "date":
                    continue
                try:
                    fields = {key: _field(key, cells[positions[key]]) if key in positions else None for key in COLUMNS}
                    if cif:
                        fields["value_basis"] = "CIF"
                        fields["cif_lkr"] = _field("cif_lkr", cells[positions["cif_lkr"]]) if "cif_lkr" in positions else None
                except ValueError as exc:
                    result.issue_count += 1
                    if len(result.issues) < 25:
                        result.issues.append(f"Row {line}: {exc}")
                    continue
                signature = hashlib.sha256(json.dumps(fields, sort_keys=True).encode()).hexdigest()
                # Preserve identical lines within each workbook. Overlap between
                # workbooks uses the highest observed multiplicity for each signature.
                seen[signature] += 1
                if seen[signature] > 1:
                    result.identical_rows += 1
                result.rows.append(TradeSourceRow(
                    import_digest=digest,
                    row_number=line,
                    record_key=f"{signature}:{seen[signature]}",
                    fields=fields,
                ))
            if positions is None:
                raise HTTPException(422, f"{filename}: required shipment headings were not found")
            if not result.rows and not result.issue_count:
                raise HTTPException(422, f"{filename} has no shipment rows")
        finally:
            workbook.close()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, f"Could not read {filename} as a shipment workbook") from exc
    return result


def preview(db: Session, workbooks: list[Workbook]) -> list[dict]:
    digests = set(db.scalars(select(TradeImport.digest).where(TradeImport.digest.in_([w.digest for w in workbooks]))))
    incoming_keys = {row.record_key for w in workbooks for row in w.rows}
    known = set()
    keys = sorted(incoming_keys)
    for offset in range(0, len(keys), 5_000):
        known.update(db.scalars(
            select(TradeSourceRow.record_key).distinct().where(
                TradeSourceRow.record_key.in_(keys[offset:offset + 5_000])
            )
        ))
    summaries = []
    for workbook in workbooks:
        already_imported = workbook.digest in digests
        overlap = sum(row.record_key in known for row in workbook.rows)
        summaries.append({
            "filename": workbook.filename,
            "valid_rows": len(workbook.rows),
            "overlap": overlap,
            "identical_rows": workbook.identical_rows,
            "already_imported": already_imported,
            "issue_count": workbook.issue_count,
            "issues": workbook.issues,
        })
        if not workbook.issue_count:
            digests.add(workbook.digest)
            known.update(row.record_key for row in workbook.rows)
    return summaries


def publish(db: Session, workbooks: list[Workbook]) -> int:
    if any(workbook.issue_count for workbook in workbooks):
        raise HTTPException(422, "Fix the validation issues in the preview before publishing")
    added = 0
    # A consistent lock order also handles simultaneous overlapping batches.
    for workbook in sorted(workbooks, key=lambda workbook: workbook.digest):
        digest = db.scalar(
            insert(TradeImport)
            .values(digest=workbook.digest, filename=workbook.filename)
            .on_conflict_do_nothing()
            .returning(TradeImport.digest)
        )
        if digest is not None:
            db.add_all(workbook.rows)
            added += 1
    db.commit()
    return added
