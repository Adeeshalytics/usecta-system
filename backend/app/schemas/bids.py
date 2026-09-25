from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class PriceOption(BaseModel):
    """A supplier price the bid can be based on."""
    kind: Literal["portal", "workspace"]
    id: UUID
    supplier_name: str | None
    price: float
    currency: str
    label: str  # e.g. "Accepted", "Complete", "Selected in workspace"


class LowestRef(BaseModel):
    tender_reference: str | None
    price: float | None  # in the currency it was bid in
    currency: str | None
    price_lkr: float | None
    local_agent_name: str | None = None


class BidRow(BaseModel):
    tender_item_id: UUID
    item_number: int | None
    item_name: str
    quantity: float | None
    unit: str | None
    # Supplier price used: portal / workspace / manual; None = nothing available yet.
    source: str | None
    auto: bool  # chosen automatically (no choice saved)
    supplier_offer_id: UUID | None = None
    trader_quote_id: UUID | None = None
    supplier_name: str | None
    supplier_price: float | None
    currency: str | None
    options: list[PriceOption] = []
    previous_lowest: LowestRef | None
    historical_lowest: LowestRef | None
    margin_pct: float | None
    margin_is_default: bool
    bid_price: float | None  # supplier price x (1 + margin %)
    diff_vs_previous_pct: float | None
    status: str  # green / amber / red / no_history (bid vs previous tender lowest)
    # Highest margin (0.1 steps) that keeps the bid below the previous tender
    # lowest; negative = the supplier price is already above it.
    max_margin_to_beat: float | None
    commission_per_unit: float | None
    commission_lkr: float | None  # (bid - supplier price) x quantity, in LKR
    bid_bond_lkr: float | None
    bidding: bool
    notes: str | None


class BidTotals(BaseModel):
    items: int
    priced: int  # items with a bid price
    bidding: int
    commission_lkr: float  # items being bid on
    bid_bond_lkr: float  # items being bid on
    missing_rates: list[str] = []  # currencies without an exchange rate


class RateInfo(BaseModel):
    currency: str
    rate: float
    rate_date: date


class BidTenderSummary(BaseModel):
    tender_id: UUID
    reference: str
    title: str | None
    status: str | None
    tender_type: str = "spmc"  # private tenders have no bid bonds
    closing_date: datetime | None
    default_margin_pct: float | None
    totals: BidTotals


class BidSheet(BidTenderSummary):
    rates: list[RateInfo]
    rows: list[BidRow]


class BidRowUpdate(BaseModel):
    """Partial update of one item; fields left out are unchanged."""
    source: Literal["auto", "portal", "workspace", "manual"] | None = None
    supplier_offer_id: UUID | None = None
    trader_quote_id: UUID | None = None
    supplier_price: float | None = Field(default=None, gt=0)
    currency: str | None = Field(default=None, max_length=10)
    supplier_name: str | None = Field(default=None, max_length=500)
    margin_pct: float | None = Field(default=None, ge=0, le=1000)  # null = use the tender default
    notes: str | None = Field(default=None, max_length=4000)
    bidding: bool | None = None


class BidDefaults(BaseModel):
    default_margin_pct: float | None = Field(default=None, ge=0, le=1000)
    apply_to_all: bool = False  # every item uses the default (clears per-item margins)
    bid_on_priced: bool = False  # tick "bidding" on every item that has a bid price
