from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class TraderBase(BaseModel):
    company_name: str
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    country: str | None = None
    product_categories: list[str] | None = None
    notes: str | None = None


class TraderCreate(TraderBase):
    pass


class TraderUpdate(BaseModel):
    company_name: str | None = None
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    country: str | None = None
    product_categories: list[str] | None = None
    notes: str | None = None


class TraderOut(TraderBase):
    id: UUID
    response_rate: Decimal | None = None
    doc_punctuality_rate: Decimal | None = None
    price_competitiveness_rate: Decimal | None = None
    reliability_score: Decimal | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class TraderManufacturerLink(BaseModel):
    id: UUID
    name: str
    country: str | None = None
    gmp_status: str | None = None

    model_config = {"from_attributes": True}


class QuoteHistoryRow(BaseModel):
    id: UUID
    tender_reference: str | None
    item_name: str | None
    unit_price: float | None
    currency: str | None
    unit_price_lkr: float | None
    your_bid_price_lkr: float | None
    selected: bool
    quote_date: str | None


class TraderDetail(TraderOut):
    manufacturers: list[TraderManufacturerLink] = []
    quote_history: list[QuoteHistoryRow] = []
