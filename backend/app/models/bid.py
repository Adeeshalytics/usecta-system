from sqlalchemy import Column, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import UUID

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk

# Where an item's supplier price comes from (see app.services.bids).
BID_SOURCES = ("portal", "workspace", "manual")


class ItemBid(Base):
    """USECTA's own bid pricing for one tender item ("My Bids").

    No row, or source None = automatic: the lowest accepted supplier-portal
    offer, else the trader quote selected in the workspace. Otherwise the price
    comes from the chosen offer / quote, or was typed in by hand.
    Bid price = supplier price x (1 + margin %)."""

    __tablename__ = "item_bids"

    id = uuid_pk()
    tender_item_id = Column(
        UUID(as_uuid=True), ForeignKey("tender_items.id", ondelete="CASCADE"),
        nullable=False, unique=True, index=True,
    )
    source = Column(String(20))
    supplier_offer_id = Column(UUID(as_uuid=True), ForeignKey("supplier_offers.id", ondelete="SET NULL"))
    trader_quote_id = Column(UUID(as_uuid=True), ForeignKey("trader_quotes.id", ondelete="SET NULL"))
    # Hand-entered price (source "manual").
    supplier_price = Column(Numeric(15, 4))
    currency = Column(String(10))
    supplier_name = Column(String(500))
    # USECTA's mark-up on the supplier price; None = the tender's default.
    margin_pct = Column(Numeric(6, 2))
    notes = Column(Text)
    updated_by = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    created_at = created_at()
    updated_at = updated_at()
