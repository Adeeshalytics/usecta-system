from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


# ---- tender items ----


class TenderItemCreate(BaseModel):
    item_name: str
    item_id: UUID | None = None
    quantity: Decimal | None = None
    unit: str | None = None
    standard: str | None = None
    item_number: int | None = None
    notes: str | None = None


class TenderItemOut(BaseModel):
    id: UUID
    tender_id: UUID
    item_id: UUID | None
    raw_item_name: str | None
    item_number: int | None
    quantity: Decimal | None
    unit: str | None
    standard: str | None
    status: str
    notes: str | None

    model_config = {"from_attributes": True}


class UploadItemsResponse(BaseModel):
    added: int
    matched: int
    unmatched: int


# ---- quotes ----


class QuoteCreate(BaseModel):
    tender_item_id: UUID
    trader_id: UUID | None = None
    unit_price: Decimal
    currency: str = "USD"
    quote_date: date | None = None
    valid_until: date | None = None
    your_margin_pct: Decimal | None = None
    freight_estimate_lkr: Decimal | None = None
    customs_duty_pct: Decimal | None = None
    notes: str | None = None


class QuoteOut(BaseModel):
    id: UUID
    tender_item_id: UUID
    trader_id: UUID | None
    unit_price: Decimal
    currency: str
    unit_price_lkr: Decimal | None
    exchange_rate_used: Decimal | None
    quote_date: date | None
    valid_until: date | None
    your_margin_pct: Decimal | None
    your_bid_price_lkr: Decimal | None
    freight_estimate_lkr: Decimal | None
    customs_duty_pct: Decimal | None
    selected: bool
    notes: str | None

    model_config = {"from_attributes": True}


# ---- comparison view ----


class QuoteComparison(BaseModel):
    id: UUID
    trader_id: UUID | None
    trader_name: str | None
    unit_price: float
    currency: str
    unit_price_lkr: float | None
    your_bid_price_lkr: float | None
    your_margin_pct: float | None
    selected: bool
    status: str  # green / amber / red / no_history (bid vs historical lowest)
    diff_pct: float | None


class ItemComparison(BaseModel):
    tender_item_id: UUID
    item_id: UUID | None
    item_name: str
    item_number: int | None
    quantity: float | None
    unit: str | None
    standard: str | None
    status: str
    historical_lowest: float | None
    historical_average: float | None
    historical_highest: float | None
    historical_records: int
    lowest_price_detail: dict | None
    quotes: list[QuoteComparison]
    selected_bid_price_lkr: float | None


class ComparisonResponse(BaseModel):
    tender_id: UUID
    tender_reference: str
    items: list[ItemComparison]
    summary: dict
