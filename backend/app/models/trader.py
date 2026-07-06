from sqlalchemy import Column, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, UUID

from app.database import Base
from app.models._mixins import created_at, updated_at, uuid_pk


class Trader(Base):
    __tablename__ = "traders"

    id = uuid_pk()
    company_name = Column(String(500), nullable=False, index=True)
    contact_person = Column(String(200))
    email = Column(String(200))
    phone = Column(String(50))
    whatsapp = Column(String(50))
    country = Column(String(100))
    product_categories = Column(ARRAY(String))
    notes = Column(Text)
    # Performance scores (auto-calculated, cached for quick access)
    response_rate = Column(Numeric(5, 2))
    doc_punctuality_rate = Column(Numeric(5, 2))
    price_competitiveness_rate = Column(Numeric(5, 2))
    reliability_score = Column(Numeric(5, 2))
    created_at = created_at()
    updated_at = updated_at()


class TraderManufacturer(Base):
    __tablename__ = "trader_manufacturers"

    trader_id = Column(
        UUID(as_uuid=True),
        ForeignKey("traders.id", ondelete="CASCADE"),
        primary_key=True,
    )
    manufacturer_id = Column(
        UUID(as_uuid=True),
        ForeignKey("manufacturers.id", ondelete="CASCADE"),
        primary_key=True,
    )
