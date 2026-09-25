from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from typing import Literal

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


class TenderItemNotes(BaseModel):
    notes: str | None = None


class ImportRow(BaseModel):
    row: int  # line in the file (1 = first item row)
    item_number: int
    item: str
    quantity: float | None
    unit: str | None
    specification: str | None
    tender_sample: str | None
    bid_bond: float | None  # LKR
    matched_item: str | None  # Item Master entry used for price history
    action: Literal["add", "update"]  # update = this item number is already in the tender
    warnings: list[str] = []


class ImportPreview(BaseModel):
    columns: dict[str, str]  # field -> heading found in the file
    ignored_columns: list[str]
    rows: list[ImportRow]
    adds: int
    updates: int
    with_bid_bond: int
    with_sample: int
    warnings: int
    uses_bid_bonds: bool = True  # False for private tenders (the column is ignored)


class UploadItemsResponse(BaseModel):
    added: int
    matched: int
    unmatched: int


# ---- quotes ----


class QuoteCreate(BaseModel):
    tender_item_id: UUID
    trader_id: UUID | None = None
    # A trader not in the list yet: typed by name, added to Traders on save.
    trader_name: str | None = None
    unit_price: Decimal
    currency: str = "USD"
    quote_date: date | None = None
    valid_until: date | None = None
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
    unit_price_usd: float | None = None
    selected: bool
    status: str  # green / amber / red / no_history (trader price vs historical lowest, in USD)
    diff_pct: float | None
    notes: str | None = None


class ItemComparison(BaseModel):
    tender_item_id: UUID
    item_id: UUID | None
    item_name: str
    item_number: int | None
    quantity: float | None
    unit: str | None
    standard: str | None
    status: str
    historical_lowest: float | None  # LKR
    historical_average: float | None
    historical_highest: float | None
    # The same in USD (quoted USD amounts, never recomputed at today's rate).
    historical_lowest_usd: float | None = None
    historical_average_usd: float | None = None
    historical_highest_usd: float | None = None
    historical_records: int
    lowest_price_detail: dict | None
    # Lowest bid in the most recent earlier SPMC tender for this item.
    previous_tender_lowest: dict | None = None
    notes: str | None = None
    quotes: list[QuoteComparison]


class ComparisonResponse(BaseModel):
    tender_id: UUID
    tender_reference: str
    items: list[ItemComparison]
    summary: dict
