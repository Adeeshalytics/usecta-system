from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

CompanyType = Literal["trader", "manufacturer", "agent"]


class CompanyRow(BaseModel):
    id: UUID
    type: CompanyType
    name: str
    country: str | None
    bid_count: int = 0  # historical tender price rows involving this company
    lowest_count: int = 0  # of those, rows that were lowest in their tender
    quote_count: int = 0  # quotes this trader gave USECTA (traders only)


class CompanyRef(BaseModel):
    id: UUID
    name: str


class AssociatedCompany(CompanyRef):
    count: int  # number of history rows shared with the viewed company


class CompanyHistoryRow(BaseModel):
    source: Literal["tender_bid", "quote"]
    tender_id: UUID | None
    tender_reference: str | None
    item_id: UUID | None
    item_name: str
    quantity: float | None
    unit: str | None
    unit_price: float | None  # L/C price
    tt_unit_price: float | None = None
    currency: str | None
    unit_price_lkr: float | None
    unit_price_usd: float | None = None  # as quoted when in USD
    is_lowest_in_tender: bool
    tender_lowest_lkr: float | None
    tender_lowest_usd: float | None = None
    diff_pct: float | None
    local_agent: CompanyRef | None
    manufacturer: CompanyRef | None
    trader: CompanyRef | None
    usecta_price_lkr: float | None  # USECTA's own bid for the same tender item
    usecta_price_usd: float | None = None
    selected: bool = False  # quote rows: chosen for USECTA's bid


class CompanyDetail(BaseModel):
    id: UUID
    type: CompanyType
    name: str
    country: str | None
    notes: str | None
    # trader contact fields
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    # manufacturer compliance fields
    gmp_status: str | None = None
    gmp_expiry: date | None = None
    ndqal_registered: bool | None = None
    ndqal_expiry: date | None = None
    website: str | None = None

    bid_count: int = 0
    lowest_count: int = 0
    quote_count: int = 0
    tender_count: int = 0
    local_agents: list[AssociatedCompany] = []
    manufacturers: list[AssociatedCompany] = []
    traders: list[AssociatedCompany] = []
    history: list[CompanyHistoryRow] = []
