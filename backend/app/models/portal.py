from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk

# Offer lifecycle.
#   Stage 1: draft -> submitted -> (changes_requested -> submitted) -> accepted | rejected
#   Stage 2: accepted (supplier uploads required documents) -> documents_submitted
#            -> (a replacement requested: back to accepted) -> complete
OFFER_STATUSES = (
    "draft", "submitted", "changes_requested", "accepted", "rejected",
    "documents_submitted", "complete",
)
SUPPLIER_EDITABLE = ("draft", "changes_requested")
STAGE2_STATUSES = ("accepted", "documents_submitted", "complete")

# Documents a supplier uploads against an offer. Stage 1 = with the quotation.
DOC_TYPES = {
    "COA": "Certificate of Analysis (COA)",
    "QUOTATION": "Quotation letter",
    "SAQ": "Duly filled Supplier Approval Questionnaire (SAQ)",
    "MFG_LICENSE": "Copy of Manufacturing License",
    "GMP": "GMP certificate(s)",
    "BUSINESS_LICENSE": "Copy of Business License or Permit (trader)",
    "CERTIFICATIONS": "Other certifications (ISO, WHO, etc.)",
    "DMF": "Drug Master File (DMF)",
    "PRODUCT_INFO": "Other product information",
    "MAL": "Manufacturer Authorization Letter",
    "POA": "Power of Attorney letter",
    "MSDS": "Material Safety Data Sheet (MSDS)",
    "OTHER": "Any other documents",
}
STAGE1_REQUIRED = ("COA", "QUOTATION")

# Stage-2 list a tender gets when first published (staff can edit it).
# The SAQ is only asked for when the supplier/manufacturer pair is new to USECTA
# (decided per offer). Documents marked saq_part normally come inside the SAQ;
# the supplier either ticks "included in the SAQ" or uploads them separately.
DEFAULT_STAGE2 = (
    # (doc_type, required, saq_part, trader_only)
    ("SAQ", True, False, False),
    ("MFG_LICENSE", True, True, False),
    ("GMP", True, True, False),
    ("BUSINESS_LICENSE", True, True, True),
    ("CERTIFICATIONS", False, True, False),
    ("DMF", True, True, False),
    ("PRODUCT_INFO", False, True, False),
    ("MAL", True, False, False),
    ("POA", True, False, False),
    ("MSDS", True, False, False),
    ("OTHER", False, False, False),
)


class ReferenceDocument(Base):
    """A file USECTA gives suppliers to read, never one they upload.

    kind "tender": reference documents for one tender, listed under its title.
    kind "sample": the shared sample library (e.g. a sample Manufacturer
    Authorization Letter). A sample for a doc_type is offered next to that
    document once an offer is accepted; doc_type None = general, offered with
    every accepted offer."""

    __tablename__ = "reference_documents"

    id = uuid_pk()
    kind = Column(String(10), nullable=False, index=True)
    tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="CASCADE"), index=True
    )
    doc_type = Column(String(20))
    title = Column(String(300), nullable=False)
    storage_key = Column(String(500), nullable=False)
    original_name = Column(String(500))
    content_type = Column(String(100))
    size_bytes = Column(Integer)
    uploaded_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    uploaded_at = created_at()


class DocumentRequirement(Base):
    """A document suppliers must provide after their offer is accepted (stage 2).
    Defined per tender; doc_type OTHER lets staff ask for anything by label."""

    __tablename__ = "document_requirements"

    id = uuid_pk()
    tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    doc_type = Column(String(20), nullable=False)
    label = Column(String(300), nullable=False)
    required = Column(Boolean, nullable=False, default=True)
    # Part of the Supplier Approval Questionnaire: only asked for with the SAQ,
    # and may be satisfied by the SAQ file itself.
    saq_part = Column(Boolean, nullable=False, default=False)
    # Only for suppliers registered as traders (not manufacturers).
    trader_only = Column(Boolean, nullable=False, default=False)
    sort_order = Column(Integer, nullable=False, default=0)
    created_at = created_at()


class SupplierOffer(Base):
    """One supplier's offer for one tender item (a supplier may make several)."""

    __tablename__ = "supplier_offers"

    id = uuid_pk()
    tender_item_id = Column(
        UUID(as_uuid=True), ForeignKey("tender_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    supplier_id = Column(
        UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    manufacturer_name = Column(String(500))
    manufacturer_country = Column(String(100))
    unit_price = Column(Numeric(15, 4))  # L/C price, the default terms
    tt_unit_price = Column(Numeric(15, 4))  # optional TT price
    currency = Column(String(10), default="USD")
    price_unit = Column(String(50))  # e.g. "per kg"
    lead_time = Column(String(200))
    validity_date = Column(Date)
    remarks = Column(Text)
    # Supplier's answer: have they supplied USECTA with this manufacturer before?
    # "No" means the Supplier Approval Questionnaire is needed after acceptance.
    supplied_before = Column(Boolean)
    status = Column(String(30), nullable=False, default="draft", index=True)
    submitted_at = Column(DateTime)
    decided_at = Column(DateTime)
    decided_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    decision_note = Column(Text)
    # Stage 2: is the Supplier Approval Questionnaire needed? Set from
    # supplied_before on acceptance; staff can change it afterwards.
    saq_required = Column(Boolean, nullable=False, default=False)
    # Requirement ids the supplier says are included inside the SAQ file.
    saq_covered = Column(JSONB, nullable=False, default=list)
    created_at = created_at()
    updated_at = updated_at()


class OfferDocument(Base):
    """An uploaded file. Re-uploading a type adds a new version; older versions
    are kept with is_current = false for the audit trail."""

    __tablename__ = "offer_documents"

    id = uuid_pk()
    offer_id = Column(
        UUID(as_uuid=True), ForeignKey("supplier_offers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    doc_type = Column(String(20), nullable=False)
    stage = Column(Integer, nullable=False, default=1)
    # Stage-2 documents answer a specific requirement.
    requirement_id = Column(
        UUID(as_uuid=True), ForeignKey("document_requirements.id", ondelete="SET NULL"), index=True
    )
    storage_key = Column(String(500), nullable=False)
    original_name = Column(String(500))
    content_type = Column(String(100))
    size_bytes = Column(Integer)
    sha256 = Column(String(64))
    version = Column(Integer, nullable=False, default=1)
    is_current = Column(Boolean, nullable=False, default=True)
    uploaded_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    uploaded_at = created_at()
    review_status = Column(String(30), nullable=False, default="pending")  # pending/approved/replace_requested
    review_note = Column(Text)


class OfferMessage(Base):
    """Thread between USECTA staff and the supplier on one offer. Status changes
    are recorded here too (kind = "status")."""

    __tablename__ = "offer_messages"

    id = uuid_pk()
    offer_id = Column(
        UUID(as_uuid=True), ForeignKey("supplier_offers.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    author_side = Column(String(10), nullable=False)  # staff / supplier / system
    kind = Column(String(10), nullable=False, default="message")  # message / status
    body = Column(Text, nullable=False)
    created_at = created_at()


class AuthToken(Base):
    """Single-use email verification / password reset token (only its hash is stored)."""

    __tablename__ = "auth_tokens"

    id = uuid_pk()
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    purpose = Column(String(20), nullable=False)  # verify_email / reset_password
    token_hash = Column(String(64), nullable=False, unique=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime)
    created_at = created_at()
