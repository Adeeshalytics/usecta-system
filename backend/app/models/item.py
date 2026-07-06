from sqlalchemy import Column, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.database import Base
from app.models._mixins import created_at, uuid_pk


class Item(Base):
    __tablename__ = "items"

    id = uuid_pk()
    canonical_name = Column(String(500), nullable=False, index=True)
    standard = Column(String(20))  # BP / USP / IP / EP
    category = Column(String(100))  # API / Excipient / Packaging etc.
    unit_of_measure = Column(String(50))
    cas_number = Column(String(50))
    description = Column(Text)
    created_at = created_at()

    aliases = relationship(
        "ItemAlias", back_populates="item", cascade="all, delete-orphan"
    )


class ItemAlias(Base):
    __tablename__ = "item_aliases"

    id = uuid_pk()
    item_id = Column(UUID(as_uuid=True), ForeignKey("items.id", ondelete="CASCADE"))
    alias = Column(String(500), nullable=False)
    source = Column(String(100))  # which tender this alias came from

    item = relationship("Item", back_populates="aliases")
