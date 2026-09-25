from sqlalchemy import Boolean, Column, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID

from app.database import Base
from app.models._mixins import created_at, uuid_pk

# USECTA staff roles; everything outside the supplier portal requires one of these.
STAFF_ROLES = ("admin", "analyst", "viewer")
SUPPLIER_ROLE = "supplier"


class User(Base):
    __tablename__ = "users"

    id = uuid_pk()
    name = Column(String(200), nullable=False)
    email = Column(String(200), unique=True, nullable=False, index=True)
    password_hash = Column(String(500), nullable=False)
    role = Column(String(20), default="analyst", nullable=False)  # admin/analyst/viewer/supplier/buyer
    notification_prefs = Column(JSONB, default=dict, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    email_verified = Column(Boolean, default=False, nullable=False)
    # Set only for supplier-portal users.
    supplier_id = Column(UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="CASCADE"), index=True)
    # Buyer portal users (role "buyer") belong to a buyer company.
    buyer_id = Column(UUID(as_uuid=True), ForeignKey("buyers.id", ondelete="CASCADE"), index=True)
    created_at = created_at()


class Notification(Base):
    __tablename__ = "notifications"

    id = uuid_pk()
    user_id = Column(UUID(as_uuid=True), nullable=True)
    type = Column(String(50))  # deadline / bid_bond_expiry / doc_expiry / quote_missing
    title = Column(String(500))
    message = Column(Text)
    related_tender_id = Column(
        UUID(as_uuid=True), ForeignKey("tenders.id"), nullable=True
    )
    link = Column(String(500))  # in-app path to open, e.g. a portal offer
    read = Column(Boolean, default=False, nullable=False)
    created_at = created_at()
