from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class NotificationOut(BaseModel):
    id: UUID
    type: str | None
    title: str | None
    message: str | None
    related_tender_id: UUID | None
    read: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class UnreadCount(BaseModel):
    unread: int


class PrefsUpdate(BaseModel):
    deadline: bool | None = None
    bid_bond_expiry: bool | None = None
    doc_expiry: bool | None = None
    quote_missing: bool | None = None
