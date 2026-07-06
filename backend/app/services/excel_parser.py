"""Excel ingestion: header auto-detection + row extraction.

pandas is imported lazily so the module can be imported without the dependency
present (e.g. during lightweight import checks).
"""
from io import BytesIO

from rapidfuzz import fuzz

EXPECTED_COLUMNS = {
    "item_name": ["item", "item name", "description", "product", "drug name", "medicine"],
    "quantity": ["qty", "quantity", "amount"],
    "unit": ["unit", "uom", "pack unit"],
    "standard": ["standard", "pharmacopoeial", "spec", "bp", "usp"],
    "local_agent": ["local agent", "agent", "importer", "local representative"],
    "manufacturer": ["manufacturer", "mfr", "mfg", "maker"],
    "trader": ["supplier", "trader", "vendor", "seller", "exporter"],
    "unit_price": ["price", "unit price", "rate", "cost"],
    "currency": ["currency", "curr"],
}


def detect_columns(headers: list[str]) -> dict:
    """Map system fields to the best-matching header via rapidfuzz.

    Returns {system_field: original_header}. Each header is used at most once.
    """
    norm = [(h, str(h).lower().strip()) for h in headers]
    detected: dict[str, str] = {}
    used: set[str] = set()
    # Order fields so more specific ones bind first.
    for field, synonyms in EXPECTED_COLUMNS.items():
        best_header = None
        best_score = 0
        for original, low in norm:
            if original in used:
                continue
            for syn in synonyms:
                score = fuzz.ratio(low, syn)
                if score > best_score:
                    best_score = score
                    best_header = original
        if best_header is not None and best_score > 65:
            detected[field] = best_header
            used.add(best_header)
    return detected


def read_excel(file_bytes: bytes) -> tuple[list[str], list[dict]]:
    """Read the first sheet of an Excel file into (headers, rows-as-dicts)."""
    import pandas as pd

    df = pd.read_excel(BytesIO(file_bytes), dtype=str)
    df = df.where(df.notna(), None)
    headers = [str(c) for c in df.columns]
    rows = df.to_dict(orient="records")
    # Normalise keys to str and strip whitespace on values.
    clean: list[dict] = []
    for r in rows:
        clean.append(
            {
                str(k): (v.strip() if isinstance(v, str) else v)
                for k, v in r.items()
            }
        )
    return headers, clean


def parse_upload(file_bytes: bytes) -> dict:
    """Full parse for the upload wizard step 1."""
    headers, rows = read_excel(file_bytes)
    return {
        "headers": headers,
        "detected_mapping": detect_columns(headers),
        "row_count": len(rows),
        "preview": rows[:5],
        "rows": rows,
    }
