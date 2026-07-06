from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel

DOCUMENT_TYPES = ["CoA", "GMP", "NDQAL", "MAL", "COO", "QuoteLetter"]
DOCUMENT_STATUSES = [
    "not_requested",
    "requested",
    "received",
    "verified",
    "expired",
]


class DocumentUpsert(BaseModel):
    tender_item_id: UUID
    document_type: str
    trader_id: UUID | None = None
    status: str | None = None
    expiry_date: date | None = None
    notes: str | None = None


class DocumentStatusUpdate(BaseModel):
    status: str
    expiry_date: date | None = None


class BulkStatusUpdate(BaseModel):
    document_type: str
    status: str
    tender_item_ids: list[UUID] | None = None  # None = all items in tender


class DocumentOut(BaseModel):
    id: UUID
    tender_item_id: UUID
    trader_id: UUID | None
    document_type: str
    status: str
    requested_at: datetime | None
    received_at: datetime | None
    expiry_date: date | None
    file_path: str | None
    notes: str | None

    model_config = {"from_attributes": True}


class DocumentGridItem(BaseModel):
    tender_item_id: UUID
    item_name: str
    item_number: int | None


class DocumentGrid(BaseModel):
    document_types: list[str]
    items: list[DocumentGridItem]
    documents: list[DocumentOut]
    progress: dict
