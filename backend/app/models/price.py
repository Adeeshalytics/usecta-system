from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk


class LocalAgent(Base):
    __tablename__ = "local_agents"

    id = uuid_pk()
    name = Column(String(500), nullable=False, index=True)
    country = Column(String(100), default="Sri Lanka")
    notes = Column(Text)
    created_at = created_at()


class ExchangeRate(Base):
    """One rate per currency pair per day: entered by hand or fetched (see
    app.services.fx)."""

    __tablename__ = "exchange_rates"
    __table_args__ = (
        Index("uq_exchange_rates_pair_date", "from_currency", "to_currency", "rate_date", unique=True),
    )

    id = uuid_pk()
    from_currency = Column(String(10), nullable=False)
    to_currency = Column(String(10), nullable=False, default="LKR")
    rate = Column(Numeric(15, 6), nullable=False)
    rate_date = Column(Date, nullable=False)
    source = Column(String(100))  # "manual" or the website it was fetched from
    created_at = created_at()


class HistoricalPrice(Base):
    __tablename__ = "historical_prices"

    id = uuid_pk()
    tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="CASCADE")
    )
    item_id = Column(UUID(as_uuid=True), ForeignKey("items.id"))
    raw_item_name = Column(String(500))
    quantity = Column(Numeric(15, 4))
    unit = Column(String(50))
    standard = Column(String(20))
    local_agent_id = Column(UUID(as_uuid=True), ForeignKey("local_agents.id"))
    local_agent_raw = Column(String(500))
    manufacturer_id = Column(UUID(as_uuid=True), ForeignKey("manufacturers.id"))
    manufacturer_raw = Column(String(500))
    trader_id = Column(UUID(as_uuid=True), ForeignKey("traders.id"))
    trader_raw = Column(String(500))
    unit_price = Column(Numeric(15, 4))  # L/C price (the default terms)
    tt_unit_price = Column(Numeric(15, 4))  # TT price, when quoted separately
    currency = Column(String(10))
    unit_price_lkr = Column(Numeric(15, 4))  # reference only, at the rate of the day it was recorded
    exchange_rate_used = Column(Numeric(15, 6))
    # USD is the base currency: the quoted price for USD bids (never recomputed).
    unit_price_usd = Column(Numeric(15, 4))
    is_lowest_in_tender = Column(Boolean, default=False)
    notes = Column(Text)
    created_at = created_at()


class TenderItem(Base):
    __tablename__ = "tender_items"

    id = uuid_pk()
    tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id", ondelete="CASCADE")
    )
    item_id = Column(UUID(as_uuid=True), ForeignKey("items.id"))
    raw_item_name = Column(String(500))
    item_number = Column(Integer)
    quantity = Column(Numeric(15, 4))
    unit = Column(String(50))
    standard = Column(String(20))
    status = Column(String(30), default="pending")  # pending/quoting/ready/submitted
    notes = Column(Text)
    specification = Column(Text)  # full spec shown to suppliers on the portal
    # Bid security (bid bond) SPMC asks for this item, in LKR, and whether USECTA
    # is bidding on it (selected items make up the total bid bond).
    bid_security_amount = Column(Numeric(15, 2))
    bid_bond_selected = Column(Boolean, nullable=False, default=False)
    created_at = created_at()

    quotes = relationship(
        "TraderQuote", back_populates="tender_item", cascade="all, delete-orphan"
    )


class TraderQuote(Base):
    __tablename__ = "trader_quotes"

    id = uuid_pk()
    tender_item_id = Column(
        UUID(as_uuid=True), ForeignKey("tender_items.id", ondelete="CASCADE")
    )
    trader_id = Column(UUID(as_uuid=True), ForeignKey("traders.id"))
    unit_price = Column(Numeric(15, 4), nullable=False)
    currency = Column(String(10), default="USD")
    unit_price_lkr = Column(Numeric(15, 4))
    exchange_rate_used = Column(Numeric(15, 6))
    quote_date = Column(Date)
    valid_until = Column(Date)
    your_margin_pct = Column(Numeric(5, 2))
    your_bid_price_lkr = Column(Numeric(15, 4))
    freight_estimate_lkr = Column(Numeric(15, 4))
    customs_duty_pct = Column(Numeric(5, 2))
    selected = Column(Boolean, default=False)
    notes = Column(Text)
    created_at = created_at()

    tender_item = relationship("TenderItem", back_populates="quotes")


class ItemDocument(Base):
    __tablename__ = "item_documents"

    id = uuid_pk()
    tender_item_id = Column(
        UUID(as_uuid=True), ForeignKey("tender_items.id", ondelete="CASCADE")
    )
    trader_id = Column(UUID(as_uuid=True), ForeignKey("traders.id"))
    document_type = Column(String(50))  # CoA/GMP/NDQAL/MAL/COO/QuoteLetter
    status = Column(String(30), default="not_requested")
    requested_at = Column(DateTime)
    received_at = Column(DateTime)
    expiry_date = Column(Date)
    file_path = Column(String(1000))
    notes = Column(Text)
    created_at = created_at()
    updated_at = updated_at()
