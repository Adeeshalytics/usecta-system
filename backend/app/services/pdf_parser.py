"""PDF item-list extraction using pdfplumber (lazy import).

Used for the tender workspace 'upload items' flow where the PDF contains an item
list (item name + quantity). Best-effort table extraction with a text fallback.
"""
import re
from io import BytesIO


def _clean(v):
    if v is None:
        return None
    v = str(v).strip()
    return v or None


def extract_items(file_bytes: bytes) -> list[dict]:
    """Return a list of {raw_item_name, quantity, unit} best-effort from a PDF."""
    import pdfplumber

    items: list[dict] = []
    with pdfplumber.open(BytesIO(file_bytes)) as pdf:
        for page in pdf.pages:
            tables = page.extract_tables() or []
            for table in tables:
                if not table or len(table) < 2:
                    continue
                header = [(_clean(c) or "").lower() for c in table[0]]
                name_idx = _find_idx(header, ["item", "description", "product", "drug"])
                qty_idx = _find_idx(header, ["qty", "quantity", "amount"])
                unit_idx = _find_idx(header, ["unit", "uom"])
                for row in table[1:]:
                    name = _clean(row[name_idx]) if name_idx is not None else None
                    if not name:
                        continue
                    items.append(
                        {
                            "raw_item_name": name,
                            "quantity": _to_num(row[qty_idx]) if qty_idx is not None else None,
                            "unit": _clean(row[unit_idx]) if unit_idx is not None else None,
                        }
                    )
    return items


def _find_idx(header: list[str], keys: list[str]) -> int | None:
    for i, h in enumerate(header):
        if any(k in h for k in keys):
            return i
    return None


def _to_num(v):
    v = _clean(v)
    if v is None:
        return None
    m = re.search(r"[-+]?\d*\.?\d+", v.replace(",", ""))
    return float(m.group()) if m else None
