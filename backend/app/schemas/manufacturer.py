from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel


class ManufacturerBase(BaseModel):
    name: str
    country: str | None = None
    gmp_status: str | None = "unknown"  # valid / expired / unknown
    gmp_expiry: date | None = None
    ndqal_registered: bool = False
    ndqal_expiry: date | None = None
    product_categories: list[str] | None = None
    website: str | None = None
    notes: str | None = None


class ManufacturerCreate(ManufacturerBase):
    pass


class ManufacturerUpdate(BaseModel):
    name: str | None = None
    country: str | None = None
    gmp_status: str | None = None
    gmp_expiry: date | None = None
    ndqal_registered: bool | None = None
    ndqal_expiry: date | None = None
    product_categories: list[str] | None = None
    website: str | None = None
    notes: str | None = None


class ManufacturerOut(ManufacturerBase):
    id: UUID
    created_at: datetime

    model_config = {"from_attributes": True}
