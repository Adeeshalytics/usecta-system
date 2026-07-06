"""Get-or-create helpers for entities referenced by name during ingestion."""
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.item import Item, ItemAlias
from app.models.manufacturer import Manufacturer
from app.models.price import LocalAgent
from app.models.trader import Trader
from app.services.fuzzy_matcher import find_best_item_match


def _norm(name: str | None) -> str | None:
    if name is None:
        return None
    n = str(name).strip()
    return n or None


def get_or_create_local_agent(db: Session, name: str | None) -> LocalAgent | None:
    name = _norm(name)
    if not name:
        return None
    existing = (
        db.query(LocalAgent)
        .filter(func.lower(LocalAgent.name) == name.lower())
        .first()
    )
    if existing:
        return existing
    agent = LocalAgent(name=name)
    db.add(agent)
    db.flush()
    return agent


def get_or_create_trader(db: Session, name: str | None) -> Trader | None:
    name = _norm(name)
    if not name:
        return None
    existing = (
        db.query(Trader)
        .filter(func.lower(Trader.company_name) == name.lower())
        .first()
    )
    if existing:
        return existing
    trader = Trader(company_name=name)
    db.add(trader)
    db.flush()
    return trader


def get_or_create_manufacturer(db: Session, name: str | None) -> Manufacturer | None:
    name = _norm(name)
    if not name:
        return None
    existing = (
        db.query(Manufacturer)
        .filter(func.lower(Manufacturer.name) == name.lower())
        .first()
    )
    if existing:
        return existing
    mfr = Manufacturer(name=name, gmp_status="unknown")
    db.add(mfr)
    db.flush()
    return mfr


def resolve_item(
    db: Session,
    raw_name: str | None,
    standard: str | None = None,
    category: str | None = None,
    unit: str | None = None,
    threshold: int = 80,
    source: str | None = None,
    auto_create: bool = True,
) -> tuple[Item | None, dict | None]:
    """Resolve a raw item name to a canonical Item.

    Returns (item, match_info). If a confident fuzzy match is found it is reused
    (and the raw name recorded as an alias). Otherwise a new Item is created when
    auto_create is True.
    """
    raw_name = _norm(raw_name)
    if not raw_name:
        return None, None

    match = find_best_item_match(raw_name, db, threshold=threshold)
    if match:
        item = db.query(Item).filter(Item.id == match["item_id"]).first()
        if item and raw_name.lower() != item.canonical_name.lower():
            _ensure_alias(db, item, raw_name, source)
        return item, match

    if not auto_create:
        return None, None

    item = Item(
        canonical_name=raw_name,
        standard=_norm(standard),
        category=_norm(category),
        unit_of_measure=_norm(unit),
    )
    db.add(item)
    db.flush()
    return item, None


def _ensure_alias(db: Session, item: Item, alias: str, source: str | None) -> None:
    exists = (
        db.query(ItemAlias)
        .filter(
            ItemAlias.item_id == item.id,
            func.lower(ItemAlias.alias) == alias.lower(),
        )
        .first()
    )
    if not exists:
        db.add(ItemAlias(item_id=item.id, alias=alias, source=source))
        db.flush()
