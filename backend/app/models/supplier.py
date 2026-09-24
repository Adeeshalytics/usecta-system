from sqlalchemy import Column, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk


class Supplier(Base):
    """A supplier company using the portal. Each has one or more portal users."""

    __tablename__ = "suppliers"

    id = uuid_pk()
    name = Column(String(500), nullable=False, index=True)
    business_type = Column(String(20))  # trader / manufacturer / both
    country = Column(String(100))
    address = Column(Text)
    contact_person = Column(String(200))
    email = Column(String(200))
    phone = Column(String(50))
    website = Column(String(500))
    status = Column(String(20), nullable=False, default="active")  # active / blocked
    # Optional link to the same company in the SPMC intelligence data.
    trader_id = Column(UUID(as_uuid=True), ForeignKey("traders.id", ondelete="SET NULL"))
    created_at = created_at()
    updated_at = updated_at()
