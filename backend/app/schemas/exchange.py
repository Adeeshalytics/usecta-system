from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class ExchangeRateCreate(BaseModel):
    from_currency: str
    to_currency: str = "LKR"
    rate: Decimal
    rate_date: date


class ExchangeRateOut(ExchangeRateCreate):
    id: UUID
    source: str | None = None
    created_at: datetime


class RefreshResult(BaseModel):
    source: str
    rate_date: date
    added: int

    model_config = {"from_attributes": True}
