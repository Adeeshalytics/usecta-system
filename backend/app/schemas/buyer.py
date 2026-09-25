"""Buyer portal schemas. Prices are USD per unit (USD is the base currency)."""
from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.models.buyer import BUYER_DOC_TYPES, PAYMENT_TERMS
from app.schemas.portal import UtcTime

PaymentTerms = Literal[tuple(PAYMENT_TERMS)]  # type: ignore[valid-type]


# ---------- account
class BuyerRegister(BaseModel):
    company_name: str = Field(min_length=2, max_length=500)
    contact_person: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=50)
    country: str | None = Field(default=None, max_length=100)


class BuyerProfile(BaseModel):
    id: UUID
    name: str
    contact_person: str | None
    email: str | None
    phone: str | None
    country: str | None

    model_config = {"from_attributes": True}


class BuyerProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=500)
    contact_person: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    country: str | None = Field(default=None, max_length=100)


class BuyerMe(BaseModel):
    user_id: UUID
    name: str
    email: str
    buyer: BuyerProfile


# ---------- requests
class RequestItemIn(BaseModel):
    item_name: str = Field(min_length=1, max_length=500)
    quantity: float = Field(gt=0)
    unit: str = Field(default="kg", min_length=1, max_length=20)
    target_price: float | None = Field(default=None, gt=0)  # USD per unit
    specification: str | None = Field(default=None, max_length=4000)


class RequestCreate(BaseModel):
    items: list[RequestItemIn] = Field(min_length=1, max_length=50)
    payment_terms: PaymentTerms | None = None
    payment_terms_other: str | None = Field(default=None, max_length=300)
    documents_required: list[str] = []
    documents_other: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=4000)

    @field_validator("documents_required")
    @classmethod
    def known_documents(cls, v: list[str]) -> list[str]:
        bad = [d for d in v if d not in BUYER_DOC_TYPES]
        if bad:
            raise ValueError(f"Unknown document type: {', '.join(bad)}")
        return list(dict.fromkeys(v))  # no duplicates, order kept


class FileOut(BaseModel):
    id: UUID
    kind: str  # spec (from the buyer) / document (from USECTA)
    doc_type: str | None
    doc_label: str | None
    request_item_id: UUID | None
    original_name: str | None
    content_type: str | None
    size_bytes: int | None
    uploaded_at: UtcTime


class ItemOut(BaseModel):
    id: UUID
    line_no: int
    item_name: str
    quantity: float | None
    unit: str | None
    target_price: float | None
    specification: str | None
    # USECTA's quote (buyers see it once the quote is sent).
    our_price: float | None = None
    lead_time: str | None = None
    quote_note: str | None = None


class RequestSummary(BaseModel):
    id: UUID
    reference: str  # R-0012
    status: str
    item_count: int
    items_preview: str
    created_at: UtcTime
    quoted_at: UtcTime | None


class RequestDetail(RequestSummary):
    payment_terms: str | None
    payment_terms_label: str | None
    documents_required: list[str]
    documents_labels: list[str]
    documents_other: str | None
    notes: str | None
    items: list[ItemOut]
    spec_files: list[FileOut]
    documents: list[FileOut] = []  # USECTA's documents (once quoted)
    quote_valid_until: date | None = None
    quote_notes: str | None = None
    accepted_at: UtcTime | None = None


class ParsedItem(BaseModel):
    item_name: str
    quantity: float | None
    unit: str | None
    target_price: float | None
    specification: str | None


class ParsedList(BaseModel):
    """Items read from an uploaded list, for the buyer to check (nothing saved)."""
    items: list[ParsedItem]
    columns: dict[str, str]
    warnings: list[str] = []


# ---------- staff side
class StaffRequestRow(RequestSummary):
    buyer_id: UUID
    buyer_name: str
    contact_person: str | None


class PriceReference(BaseModel):
    """SPMC price history for the matched Item Master item (staff only)."""
    matched_item: str | None = None
    historical_lowest_usd: float | None = None
    historical_lowest_tender: str | None = None
    latest_tender_lowest_usd: float | None = None
    latest_tender: str | None = None


class Sourcing(BaseModel):
    """The item in the private tender made from this request (staff only)."""
    tender_item_id: UUID
    offers: int = 0  # supplier offers received (not drafts)
    supplier_name: str | None = None  # the supplier price My Bids uses
    supplier_price: float | None = None
    margin_pct: float | None = None
    bid_price: float | None = None  # supplier price + USECTA's margin (My Bids)
    currency: str | None = None


class StaffItemOut(ItemOut):
    reference: PriceReference = PriceReference()
    sourcing: Sourcing | None = None


class StaffRequestDetail(RequestDetail):
    buyer: BuyerProfile
    buyer_status: str
    items: list[StaffItemOut]
    closed_at: UtcTime | None = None
    # "Source from suppliers": the private tender made from this request.
    tender_id: UUID | None = None
    tender_reference: str | None = None
    tender_published: bool = False


class QuoteItemIn(BaseModel):
    id: UUID
    our_price: float | None = Field(default=None, gt=0)
    lead_time: str | None = Field(default=None, max_length=200)
    quote_note: str | None = Field(default=None, max_length=2000)


class QuoteUpdate(BaseModel):
    items: list[QuoteItemIn] = []
    quote_valid_until: date | None = None
    quote_notes: str | None = Field(default=None, max_length=4000)


class BuyerStatusUpdate(BaseModel):
    status: Literal["active", "blocked"]


class BuyerSummary(BaseModel):
    counts: dict[str, int] = {}  # requests per status
