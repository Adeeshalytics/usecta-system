"""Supplier portal request/response shapes.

Supplier-facing shapes deliberately exclude SPMC references, closing dates,
historical prices and anything about other suppliers.
"""
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, PlainSerializer, field_validator

from app.config import settings

# Timestamps are stored without a timezone. Event times (created, submitted,
# decided, uploaded) are UTC; deadlines and tender dates are Sri Lanka wall-clock
# time. Both are sent with an explicit offset so browsers anywhere agree.
_LOCAL_TZ = timezone(timedelta(minutes=settings.APP_UTC_OFFSET_MINUTES))
UtcTime = Annotated[datetime, PlainSerializer(lambda d: d.replace(tzinfo=timezone.utc).isoformat())]
LocalTime = Annotated[datetime, PlainSerializer(lambda d: d.replace(tzinfo=_LOCAL_TZ).isoformat())]

BusinessType = Literal["trader", "manufacturer", "both"]
Currency = Literal["USD", "EUR", "LKR", "GBP", "INR", "CNY"]


# ---------- account ----------
class SupplierRegister(BaseModel):
    company_name: str = Field(min_length=2, max_length=300)
    business_type: BusinessType
    country: str = Field(min_length=2, max_length=100)
    contact_person: str = Field(min_length=2, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    address: str | None = Field(default=None, max_length=1000)
    website: str | None = Field(default=None, max_length=500)


class TokenBody(BaseModel):
    token: str = Field(min_length=10, max_length=200)


class ForgotPassword(BaseModel):
    email: EmailStr


class ResetPassword(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=200)


class SupplierProfile(BaseModel):
    id: UUID
    name: str
    business_type: str | None
    country: str | None
    address: str | None
    contact_person: str | None
    email: str | None
    phone: str | None
    website: str | None

    model_config = {"from_attributes": True}


class SupplierProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=300)
    business_type: BusinessType | None = None
    country: str | None = Field(default=None, max_length=100)
    address: str | None = Field(default=None, max_length=1000)
    contact_person: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    website: str | None = Field(default=None, max_length=500)


class PortalMe(BaseModel):
    user_id: UUID
    name: str
    email: str
    email_verified: bool
    verification_required: bool
    supplier: SupplierProfile


# ---------- tenders (supplier view) ----------
class PortalTenderSummary(BaseModel):
    id: UUID
    title: str
    intro: str | None
    deadline: LocalTime | None
    is_open: bool
    item_count: int
    my_offer_count: int


class MyOfferBrief(BaseModel):
    id: UUID
    status: str
    unit_price: float | None
    currency: str | None
    manufacturer_name: str | None


class PortalItem(BaseModel):
    id: UUID
    item_number: int | None
    name: str
    specification: str | None
    quantity: float | None
    unit: str | None
    my_offers: list[MyOfferBrief] = []


class ReferenceOut(BaseModel):
    """A file USECTA gives suppliers: a tender reference document or a sample."""
    id: UUID
    kind: str  # tender / sample
    doc_type: str | None = None  # sample: the document it is a sample of (None = general)
    doc_label: str | None = None
    title: str
    original_name: str | None
    content_type: str | None
    size_bytes: int | None
    uploaded_at: UtcTime


class PortalTenderDetail(PortalTenderSummary):
    items: list[PortalItem] = []
    references: list[ReferenceOut] = []  # shown under the tender title


# ---------- offers ----------
class OfferFields(BaseModel):
    manufacturer_name: str | None = Field(default=None, max_length=500)
    manufacturer_country: str | None = Field(default=None, max_length=100)
    unit_price: float | None = Field(default=None, gt=0)
    tt_unit_price: float | None = Field(default=None, gt=0)
    currency: Currency | None = None
    price_unit: str | None = Field(default=None, max_length=50)
    lead_time: str | None = Field(default=None, max_length=200)
    validity_date: date | None = None
    remarks: str | None = Field(default=None, max_length=4000)
    # Have you supplied USECTA with this manufacturer before? (No -> SAQ needed)
    supplied_before: bool | None = None


class DocumentOut(BaseModel):
    id: UUID
    doc_type: str
    doc_label: str
    stage: int
    original_name: str | None
    content_type: str | None
    size_bytes: int | None
    version: int
    uploaded_at: UtcTime
    requirement_id: UUID | None = None
    review_status: str
    review_note: str | None


class RequirementOut(BaseModel):
    id: UUID
    doc_type: str
    label: str
    required: bool
    saq_part: bool = False  # part of the Supplier Approval Questionnaire
    trader_only: bool = False

    model_config = {"from_attributes": True}


class RequirementStatus(RequirementOut):
    document: "DocumentOut | None" = None
    included_in_saq: bool = False  # supplier says it is inside the SAQ file


Stage2DocType = Literal[
    "SAQ", "MFG_LICENSE", "GMP", "BUSINESS_LICENSE", "CERTIFICATIONS", "DMF", "PRODUCT_INFO",
    "MAL", "POA", "MSDS", "OTHER",
]


class RequirementIn(BaseModel):
    id: UUID | None = None  # omit to add a new requirement
    doc_type: Stage2DocType
    label: str = Field(min_length=2, max_length=300)
    required: bool = True
    saq_part: bool = False
    trader_only: bool = False


class IncludedInSaq(BaseModel):
    included: bool


class SaqUpdate(BaseModel):
    saq_required: bool


class AskSeparately(BaseModel):
    note: str = Field(min_length=1, max_length=4000)


class PortalNotificationOut(BaseModel):
    id: UUID
    title: str | None
    message: str | None
    link: str | None
    read: bool
    created_at: UtcTime

    model_config = {"from_attributes": True}


class DocReview(BaseModel):
    action: Literal["approve", "replace"]
    note: str | None = Field(default=None, max_length=4000)


class MessageOut(BaseModel):
    id: UUID
    author_side: str
    author_name: str | None
    kind: str
    body: str
    created_at: UtcTime


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)

    @field_validator("body")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Message cannot be empty")
        return v.strip()


class OfferOut(OfferFields):
    id: UUID
    status: str
    tender_id: UUID
    tender_title: str
    tender_item_id: UUID
    item_number: int | None
    item_name: str
    quantity: float | None
    unit: str | None
    submitted_at: UtcTime | None
    decided_at: UtcTime | None
    decision_note: str | None
    created_at: UtcTime
    updated_at: UtcTime
    can_edit: bool
    missing_documents: list[str] = []  # required stage-1 doc types not yet uploaded


class OfferDetail(OfferOut):
    specification: str | None
    deadline: LocalTime | None
    documents: list[DocumentOut] = []
    messages: list[MessageOut] = []
    # Stage 2 (after acceptance): what USECTA asks for, and where each stands.
    requirements: list[RequirementStatus] = []
    stage2_missing: list[str] = []
    can_upload_documents: bool = False
    saq_required: bool = False
    # Ask "Have you supplied USECTA with this manufacturer before?" (SPMC tenders).
    asks_supplied_before: bool = True
    # Sample letters / blank forms for the documents asked for (after acceptance).
    samples: list[ReferenceOut] = []


# ---------- staff side ----------
class PortalTenderSettings(BaseModel):
    published_to_portal: bool | None = None
    portal_title: str | None = Field(default=None, max_length=300)
    portal_intro: str | None = Field(default=None, max_length=10000)
    portal_deadline: datetime | None = None  # Sri Lanka wall-clock time

    @field_validator("portal_deadline")
    @classmethod
    def to_local_naive(cls, v: datetime | None) -> datetime | None:
        # Stored without a timezone; convert any explicit offset to Sri Lanka time.
        if v is not None and v.tzinfo is not None:
            v = v.astimezone(_LOCAL_TZ).replace(tzinfo=None)
        return v


class ItemSpecUpdate(BaseModel):
    specification: str | None = Field(default=None, max_length=20000)


class AdminItemRow(BaseModel):
    id: UUID
    item_number: int | None
    name: str
    matched_item: str | None = None  # Item Master entry used for price history
    raw_item_name: str | None
    specification: str | None
    quantity: float | None
    unit: str | None
    offer_count: int
    submitted_count: int
    accepted_count: int
    best_price_lkr: float | None


class AdminTenderPortal(BaseModel):
    id: UUID
    reference: str
    status: str | None
    closing_date: LocalTime | None
    published_to_portal: bool
    portal_title: str | None
    portal_intro: str | None
    portal_deadline: LocalTime | None
    items: list[AdminItemRow]
    tender_type: str = "spmc"
    requirements: list[RequirementOut] = []
    references: list[ReferenceOut] = []


class StaffOfferRow(BaseModel):
    id: UUID
    status: str
    supplier_id: UUID
    supplier_name: str
    tender_id: UUID
    tender_reference: str
    tender_title: str
    tender_item_id: UUID
    item_number: int | None
    item_name: str
    matched_item: str | None = None  # Item Master entry used for price history
    manufacturer_name: str | None
    unit_price: float | None
    tt_unit_price: float | None
    currency: str | None
    price_lkr: float | None
    submitted_at: UtcTime | None
    updated_at: UtcTime
    document_count: int
    message_count: int


class BenchmarkRow(BaseModel):
    tender_reference: str
    lowest_price: float | None
    lowest_currency: str | None
    lowest_price_lkr: float | None
    lowest_price_usd: float | None = None  # as quoted when in USD
    lowest_by: str | None
    usecta_price_lkr: float | None
    usecta_price_usd: float | None = None


class StaffOfferDetail(StaffOfferRow):
    manufacturer_country: str | None
    price_unit: str | None
    lead_time: str | None
    validity_date: date | None
    remarks: str | None
    specification: str | None
    quantity: float | None
    unit: str | None
    decided_at: UtcTime | None
    decision_note: str | None
    supplier_contact: str | None
    supplier_email: str | None
    supplier_phone: str | None
    supplier_country: str | None
    documents: list[DocumentOut] = []
    messages: list[MessageOut] = []
    benchmarks: list[BenchmarkRow] = []  # recent SPMC results for this item (staff only)
    requirements: list[RequirementStatus] = []
    stage2_missing: list[str] = []
    saq_required: bool = False
    supplied_before: bool | None = None
    spmc: bool = True  # SPMC tender (SAQ applies); False = private tender


class Decision(BaseModel):
    action: Literal["accept", "reject", "request_changes", "complete"]
    note: str | None = Field(default=None, max_length=4000)


class SupplierUserOut(BaseModel):
    id: UUID
    name: str
    email: str
    email_verified: bool
    is_active: bool
    created_at: UtcTime

    model_config = {"from_attributes": True}


class AdminSupplierRow(SupplierProfile):
    status: str
    trader_id: UUID | None
    created_at: UtcTime
    users: list[SupplierUserOut] = []
    offer_count: int = 0


class AdminSupplierUpdate(BaseModel):
    status: Literal["active", "blocked"] | None = None
    trader_id: UUID | None = None


class PortalSummary(BaseModel):
    awaiting_review: int
    published_tenders: int
    suppliers: int
    counts: dict[str, int] = {}  # offers per status (drafts excluded), for the tab counts
