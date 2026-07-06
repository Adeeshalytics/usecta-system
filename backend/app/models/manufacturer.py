from sqlalchemy import Boolean, Column, Date, String, Text
from sqlalchemy.dialects.postgresql import ARRAY

from app.database import Base
from app.models._mixins import created_at, uuid_pk


class Manufacturer(Base):
    __tablename__ = "manufacturers"

    id = uuid_pk()
    name = Column(String(500), nullable=False, index=True)
    country = Column(String(100))
    gmp_status = Column(String(20))  # valid / expired / unknown
    gmp_expiry = Column(Date)
    ndqal_registered = Column(Boolean, default=False)
    ndqal_expiry = Column(Date)
    product_categories = Column(ARRAY(String))
    website = Column(String(500))
    notes = Column(Text)
    created_at = created_at()
