from pydantic import BaseModel


class ParseResponse(BaseModel):
    headers: list[str]
    detected_mapping: dict[str, str]
    row_count: int
    preview: list[dict]
    rows: list[dict]


class ImportRequest(BaseModel):
    # mapping: system_field -> excel header
    mapping: dict[str, str]
    rows: list[dict]
    default_currency: str = "USD"
    match_threshold: int = 80


class ImportResponse(BaseModel):
    imported: int
    skipped_duplicates: int
    items_created: int
    items_matched: int
    unmatched_rows: int
