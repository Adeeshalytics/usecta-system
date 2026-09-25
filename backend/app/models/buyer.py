"""Buyer portal: buyers (clients / manufacturers) post what they need; USECTA
quotes and sends the documents they asked for. Only USECTA staff and the
buyer who posted a request can see it. Prices are in USD (the base currency).
"""
from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, Numeric, Sequence, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk

BUYER_ROLE = "buyer"

# Documents a buyer can ask for.
BUYER_DOC_TYPES = {
    "COA": "Certificate of Analysis (COA)",
    "MSDS": "Material Safety Data Sheet (MSDS)",
    "SPEC": "Specification sheet",
    "GMP": "GMP certificate",
    "DMF": "Drug Master File (DMF)",
    "COO": "Certificate of Origin",
    "OTHER": "Other",
}

PAYMENT_TERMS = {
    "LC_SIGHT": "L/C at sight",
    "TT_ADVANCE": "TT in advance",
    "TT_30": "TT 30 days",
    "TT_60": "TT 60 days",
    "CAD": "CAD (cash against documents)",
    "OTHER": "Other",
}

# new -> quoted (USECTA sent its quote) -> accepted (buyer) | closed (either way)
REQUEST_STATUSES = ("new", "quoted", "accepted", "closed")

request_number_seq = Sequence("buyer_request_number_seq")


class Buyer(Base):
    """A buyer company. Each has one or more buyer users (role "buyer")."""

    __tablename__ = "buyers"

    id = uuid_pk()
    name = Column(String(500), nullable=False, index=True)
    contact_person = Column(String(200))
    email = Column(String(200))
    phone = Column(String(50))
    country = Column(String(100))
    status = Column(String(20), nullable=False, default="active")  # active / blocked
    created_at = created_at()
    updated_at = updated_at()


class BuyerRequest(Base):
    """One request from a buyer (one or more items), and USECTA's quote for it."""

    __tablename__ = "buyer_requests"

    id = uuid_pk()
    number = Column(Integer, request_number_seq, server_default=request_number_seq.next_value(),
                    nullable=False, unique=True)  # shown as R-0012
    buyer_id = Column(UUID(as_uuid=True), ForeignKey("buyers.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    status = Column(String(20), nullable=False, default="new", index=True)
    payment_terms = Column(String(20))
    payment_terms_other = Column(String(300))
    documents_required = Column(JSONB, nullable=False, default=list)  # BUYER_DOC_TYPES keys
    documents_other = Column(String(500))
    notes = Column(Text)
    # "Source from suppliers": the private tender made from this request.
    tender_id = Column(UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="SET NULL"))
    # USECTA's quote (the buyer sees it once sent).
    quote_valid_until = Column(Date)
    quote_notes = Column(Text)
    quoted_at = Column(DateTime)
    accepted_at = Column(DateTime)
    closed_at = Column(DateTime)
    created_at = created_at()
    updated_at = updated_at()


class BuyerRequestItem(Base):
    __tablename__ = "buyer_request_items"

    id = uuid_pk()
    request_id = Column(UUID(as_uuid=True), ForeignKey("buyer_requests.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    line_no = Column(Integer, nullable=False, default=1)
    item_name = Column(String(500), nullable=False)
    quantity = Column(Numeric(15, 4))
    unit = Column(String(20), default="kg")
    target_price = Column(Numeric(15, 4))  # USD per unit
    specification = Column(Text)
    # Item Master match, for USECTA's own price reference only (never shown to buyers).
    item_id = Column(UUID(as_uuid=True), ForeignKey("items.id", ondelete="SET NULL"))
    # The same item in the private tender made from this request (supplier offers, My Bids).
    tender_item_id = Column(UUID(as_uuid=True), ForeignKey("tender_items.id", ondelete="SET NULL"))
    # USECTA's quote for this line.
    our_price = Column(Numeric(15, 4))  # USD per unit
    lead_time = Column(String(200))
    quote_note = Column(Text)


class BuyerFile(Base):
    """kind "spec": a specification the buyer attached; kind "document": a
    document USECTA sends (visible to the buyer once the quote is sent)."""

    __tablename__ = "buyer_files"

    id = uuid_pk()
    request_id = Column(UUID(as_uuid=True), ForeignKey("buyer_requests.id", ondelete="CASCADE"),
                        nullable=False, index=True)
    request_item_id = Column(UUID(as_uuid=True), ForeignKey("buyer_request_items.id", ondelete="SET NULL"))
    kind = Column(String(10), nullable=False)
    doc_type = Column(String(20))
    storage_key = Column(String(500), nullable=False)
    original_name = Column(String(500))
    content_type = Column(String(100))
    size_bytes = Column(Integer)
    uploaded_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    uploaded_at = created_at()
