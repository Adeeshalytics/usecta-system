from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel


class SubmissionItemInput(BaseModel):
    tender_item_id: UUID
    trader_id: UUID | None = None
    final_bid_price_lkr: Decimal | None = None


class SubmissionCreate(BaseModel):
    submitted_by: str | None = None
    submitted_at: datetime | None = None
    notes: str | None = None
    items: list[SubmissionItemInput] | None = None  # None = derive from selected quotes


class OutcomeUpdate(BaseModel):
    outcome: str  # won / lost / no_award / partial
    awarded_price_lkr: Decimal | None = None
    awarded_agent_name: str | None = None
    notes: str | None = None


class SubmissionItemOut(BaseModel):
    id: UUID
    tender_item_id: UUID | None
    item_name: str | None
    trader_id: UUID | None
    trader_name: str | None
    final_bid_price_lkr: Decimal | None
    outcome: str | None
    awarded_price_lkr: Decimal | None
    awarded_agent_id: UUID | None
    notes: str | None


class SubmissionOut(BaseModel):
    id: UUID
    tender_id: UUID
    submitted_by: str | None
    submitted_at: datetime | None
    notes: str | None
    items: list[SubmissionItemOut]


class OutcomeSummary(BaseModel):
    total: int
    won: int
    lost: int
    no_award: int
    partial: int
    pending: int
