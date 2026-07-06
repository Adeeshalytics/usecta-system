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
    created_at: datetime

    model_config = {"from_attributes": True}
