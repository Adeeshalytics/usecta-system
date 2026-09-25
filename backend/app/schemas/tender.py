from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class BidBondBase(BaseModel):
    bank_name: str | None = None
    amount: Decimal | None = None
    currency: str = "LKR"
    issue_date: date | None = None
    expiry_date: date | None = None
    status: str = "active"
    notes: str | None = None


class BidBondCreate(BidBondBase):
    pass


class BidBondOut(BidBondBase):
    id: UUID
    tender_id: UUID

    model_config = {"from_attributes": True}


TenderType = Literal["spmc", "private"]


class TenderBase(BaseModel):
    reference: str
    authority: str = "SPMC"
    tender_type: TenderType = "spmc"
    title: str | None = None
    closing_date: datetime | None = None
    pre_bid_date: datetime | None = None
    submission_address: str | None = None
    status: str = "active"
    notes: str | None = None


class TenderCreate(TenderBase):
    # Left out: "spmc" when the reference starts with SPMC, otherwise "private".
    tender_type: TenderType | None = None


class TenderUpdate(BaseModel):
    reference: str | None = None
    authority: str | None = None
    tender_type: TenderType | None = None
    title: str | None = None
    closing_date: datetime | None = None
    pre_bid_date: datetime | None = None
    submission_address: str | None = None
    status: str | None = None
    notes: str | None = None


class TenderOut(TenderBase):
    id: UUID
    published_to_portal: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class BidSecurityItem(BaseModel):
    id: UUID
    item_number: int | None
    name: str
    amount: float | None  # LKR
    selected: bool


class BidSecurity(BaseModel):
    items: list[BidSecurityItem]
    selected_total: float  # sum of the selected items' amounts (LKR)


class BidSecurityUpdate(BaseModel):
    selected: bool | None = None
    amount: float | None = None


class TenderDetail(TenderOut):
    bid_bonds: list[BidBondOut] = []
