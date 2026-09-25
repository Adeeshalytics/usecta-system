from uuid import UUID

from pydantic import BaseModel

from app.schemas.portal import UtcTime


class NotificationOut(BaseModel):
    id: UUID
    type: str | None
    title: str | None
    message: str | None
    related_tender_id: UUID | None
    link: str | None = None  # page to open, e.g. a supplier offer
    read: bool
    created_at: UtcTime  # stored in UTC; sent with the offset so browsers show local time

    model_config = {"from_attributes": True}


class UnreadCount(BaseModel):
    unread: int


class PrefsUpdate(BaseModel):
    deadline: bool | None = None
    bid_bond_expiry: bool | None = None
    doc_expiry: bool | None = None
    quote_missing: bool | None = None
    supplier_portal: bool | None = None
    buyer_request: bool | None = None
