from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class ItemAliasBase(BaseModel):
    alias: str
    source: str | None = None


class ItemAliasCreate(ItemAliasBase):
    pass


class ItemAliasOut(ItemAliasBase):
    id: UUID
    item_id: UUID

    model_config = {"from_attributes": True}


class ItemBase(BaseModel):
    canonical_name: str
    standard: str | None = None
    category: str | None = None
    unit_of_measure: str | None = None
    cas_number: str | None = None
    description: str | None = None


class ItemCreate(ItemBase):
    pass


class ItemUpdate(BaseModel):
    canonical_name: str | None = None
    standard: str | None = None
    category: str | None = None
    unit_of_measure: str | None = None
    cas_number: str | None = None
    description: str | None = None


class ItemOut(ItemBase):
    id: UUID
    created_at: datetime

    model_config = {"from_attributes": True}


class ItemDetail(ItemOut):
    aliases: list[ItemAliasOut] = []


class FuzzyMatch(BaseModel):
    item_id: UUID
    canonical_name: str
    confidence: float
    matched_on: str  # canonical / alias
    matched_name: str
