from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class CompetitorOut(BaseModel):
    id: UUID
    name: str
    country: str | None
    notes: str | None
    created_at: datetime
    bid_count: int = 0
    lowest_count: int = 0  # times they held the lowest price in a tender

    model_config = {"from_attributes": True}


class CompetitorHistoryRow(BaseModel):
    item_id: UUID | None
    item_name: str
    tender_reference: str | None
    unit_price_lkr: float | None
    currency: str | None
    unit_price: float | None
    item_lowest_lkr: float | None
    diff_pct: float | None
    is_lowest_in_tender: bool
