from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk


class Tender(Base):
    __tablename__ = "tenders"

    id = uuid_pk()
    reference = Column(String(50), unique=True, nullable=False, index=True)
    authority = Column(String(100), default="SPMC")  # SPMC, or the client of a private tender
    # "spmc" (SPMC government tender: SAQ, bid bonds, SPMC price history) or
    # "private" (a private client). Internal only; suppliers never see it.
    tender_type = Column(String(10), nullable=False, default="spmc", server_default="spmc")
    title = Column(Text)
    closing_date = Column(DateTime)
    pre_bid_date = Column(DateTime)
    submission_address = Column(Text)
    status = Column(String(20), default="active")  # active/closed/awarded/cancelled
    notes = Column(Text)
    # Supplier portal: suppliers see these instead of the SPMC reference/dates.
    published_to_portal = Column(Boolean, default=False, nullable=False)
    portal_title = Column(String(300))
    portal_intro = Column(Text)
    portal_deadline = Column(DateTime)
    # My Bids: USECTA's default mark-up for this tender's items.
    default_margin_pct = Column(Numeric(6, 2))
    created_at = created_at()
    updated_at = updated_at()

    bid_bonds = relationship(
        "BidBond", back_populates="tender", cascade="all, delete-orphan"
    )


class BidBond(Base):
    __tablename__ = "bid_bonds"

    id = uuid_pk()
    tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="CASCADE")
    )
    bank_name = Column(String(200))
    amount = Column(Numeric(15, 2))
    currency = Column(String(10), default="LKR")
    issue_date = Column(Date)
    expiry_date = Column(Date)
    status = Column(String(20), default="active")  # active/submitted/returned/forfeited
    notes = Column(Text)
    created_at = created_at()

    tender = relationship("Tender", back_populates="bid_bonds")


class BidSubmission(Base):
    __tablename__ = "bid_submissions"

    id = uuid_pk()
    tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="CASCADE")
    )
    submitted_at = Column(DateTime)
    submitted_by = Column(String(200))
    notes = Column(Text)
    created_at = created_at()

    items = relationship(
        "BidSubmissionItem", back_populates="submission", cascade="all, delete-orphan"
    )


class BidSubmissionItem(Base):
    __tablename__ = "bid_submission_items"

    id = uuid_pk()
    submission_id = Column(
        UUID(as_uuid=True), ForeignKey("bid_submissions.id", ondelete="CASCADE")
    )
    tender_item_id = Column(UUID(as_uuid=True), ForeignKey("tender_items.id"))
    trader_id = Column(UUID(as_uuid=True), ForeignKey("traders.id"))
    final_bid_price_lkr = Column(Numeric(15, 4))
    outcome = Column(String(20))  # won/lost/no_award/partial
    awarded_price_lkr = Column(Numeric(15, 4))
    awarded_agent_id = Column(UUID(as_uuid=True), ForeignKey("local_agents.id"))
    notes = Column(Text)

    submission = relationship("BidSubmission", back_populates="items")
