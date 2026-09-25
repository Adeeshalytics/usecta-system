from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item, ItemAlias
from app.models.manufacturer import Manufacturer
from app.models.price import HistoricalPrice, LocalAgent
from app.models.tender import Tender
from app.models.trader import Trader
from app.schemas.item import (
    FuzzyMatch,
    ItemAliasCreate,
    ItemAliasOut,
    ItemCreate,
    ItemDetail,
    ItemOut,
    ItemUpdate,
)
from app.services.benchmarks import get_price_stats
from app.services.fuzzy_matcher import suggest_items

router = APIRouter(
    prefix="/api/items",
    tags=["items"],
    dependencies=[Depends(get_current_user)],
)


def _get_item(item_id: UUID, db: Session) -> Item:
    item = db.query(Item).filter(Item.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return item


@router.get("", response_model=list[ItemOut])
def list_items(
    q: str | None = Query(default=None, description="Search canonical name"),
    category: str | None = None,
    standard: str | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Item)
    if q:
        query = query.filter(Item.canonical_name.ilike(f"%{q}%"))
    if category:
        query = query.filter(Item.category == category)
    if standard:
        query = query.filter(Item.standard == standard)
    return query.order_by(Item.canonical_name).all()


@router.post("", response_model=ItemOut, status_code=201)
def create_item(body: ItemCreate, db: Session = Depends(get_db)):
    item = Item(**body.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.get("/suggest", response_model=list[FuzzyMatch])
def suggest(
    name: str = Query(min_length=2),
    db: Session = Depends(get_db),
):
    """Fuzzy 'did you mean' suggestions for a raw item name."""
    return suggest_items(name, db)


@router.get("/{item_id}/price-history")
def price_history(item_id: UUID, db: Session = Depends(get_db)):
    """Every historical price record for an item, newest tender first."""
    _get_item(item_id, db)
    rows = (
        db.query(HistoricalPrice, Tender, LocalAgent, Trader, Manufacturer)
        .outerjoin(Tender, Tender.id == HistoricalPrice.tender_id)
        .outerjoin(LocalAgent, LocalAgent.id == HistoricalPrice.local_agent_id)
        .outerjoin(Trader, Trader.id == HistoricalPrice.trader_id)
        .outerjoin(Manufacturer, Manufacturer.id == HistoricalPrice.manufacturer_id)
        .filter(HistoricalPrice.item_id == item_id)
        .order_by(HistoricalPrice.unit_price_usd.asc().nullslast())  # lowest USD first
        .all()
    )
    out = []
    for hp, tender, agent, trader, mfr in rows:
        out.append(
            {
                "id": str(hp.id),
                "tender_id": str(hp.tender_id) if hp.tender_id else None,
                "tender_reference": tender.reference if tender else None,
                "closing_date": tender.closing_date.isoformat()
                if tender and tender.closing_date
                else None,
                "raw_item_name": hp.raw_item_name,
                "unit_price": float(hp.unit_price) if hp.unit_price is not None else None,
                "tt_unit_price": float(hp.tt_unit_price)
                if hp.tt_unit_price is not None
                else None,
                "currency": hp.currency,
                "unit_price_lkr": float(hp.unit_price_lkr)
                if hp.unit_price_lkr is not None
                else None,
                # As quoted when in USD; never recomputed from LKR at today's rate.
                "unit_price_usd": float(hp.unit_price_usd) if hp.unit_price_usd is not None else None,
                "quantity": float(hp.quantity) if hp.quantity is not None else None,
                "unit": hp.unit,
                "standard": hp.standard,
                "local_agent_id": str(hp.local_agent_id) if hp.local_agent_id else None,
                "local_agent": agent.name if agent else hp.local_agent_raw,
                "trader_id": str(hp.trader_id) if hp.trader_id else None,
                "trader": trader.company_name if trader else hp.trader_raw,
                "manufacturer": mfr.name if mfr else hp.manufacturer_raw,
                "is_lowest_in_tender": hp.is_lowest_in_tender,
            }
        )
    return out


@router.get("/{item_id}/lowest-price")
def lowest_price(item_id: UUID, db: Session = Depends(get_db)):
    """All-time lowest price + full source context (from item_price_stats)."""
    _get_item(item_id, db)
    stats = get_price_stats(db, item_id)
    if not stats:
        return {"lowest": None, "records": 0, "lowest_price_detail": None}
    return stats


@router.get("/{item_id}", response_model=ItemDetail)
def get_item(item_id: UUID, db: Session = Depends(get_db)):
    return _get_item(item_id, db)


@router.patch("/{item_id}", response_model=ItemOut)
def update_item(item_id: UUID, body: ItemUpdate, db: Session = Depends(get_db)):
    item = _get_item(item_id, db)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(item, k, v)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/{item_id}", status_code=204)
def delete_item(item_id: UUID, db: Session = Depends(get_db)):
    item = _get_item(item_id, db)
    db.delete(item)
    db.commit()


# ---- Aliases ----


@router.get("/{item_id}/aliases", response_model=list[ItemAliasOut])
def list_aliases(item_id: UUID, db: Session = Depends(get_db)):
    _get_item(item_id, db)
    return db.query(ItemAlias).filter(ItemAlias.item_id == item_id).all()


@router.post("/{item_id}/aliases", response_model=ItemAliasOut, status_code=201)
def add_alias(item_id: UUID, body: ItemAliasCreate, db: Session = Depends(get_db)):
    _get_item(item_id, db)
    existing = (
        db.query(ItemAlias)
        .filter(ItemAlias.item_id == item_id, ItemAlias.alias == body.alias)
        .first()
    )
    if existing:
        return existing
    alias = ItemAlias(item_id=item_id, **body.model_dump())
    db.add(alias)
    db.commit()
    db.refresh(alias)
    return alias


@router.delete("/{item_id}/aliases/{alias_id}", status_code=204)
def delete_alias(item_id: UUID, alias_id: UUID, db: Session = Depends(get_db)):
    alias = (
        db.query(ItemAlias)
        .filter(ItemAlias.id == alias_id, ItemAlias.item_id == item_id)
        .first()
    )
    if not alias:
        raise HTTPException(status_code=404, detail="Alias not found")
    db.delete(alias)
    db.commit()
