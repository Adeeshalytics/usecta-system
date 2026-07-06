from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item
from app.models.price import HistoricalPrice, LocalAgent
from app.models.tender import Tender
from app.schemas.competitor import CompetitorHistoryRow, CompetitorOut
from app.services.benchmarks import get_price_stats_bulk

router = APIRouter(
    prefix="/api/competitors",
    tags=["competitors"],
    dependencies=[Depends(get_current_user)],
)


@router.get("", response_model=list[CompetitorOut])
def list_competitors(q: str | None = Query(default=None), db: Session = Depends(get_db)):
    query = db.query(LocalAgent)
    if q:
        query = query.filter(LocalAgent.name.ilike(f"%{q}%"))
    agents = query.order_by(LocalAgent.name).all()

    # Aggregate bid + lowest counts per agent.
    counts = dict(
        db.query(HistoricalPrice.local_agent_id, func.count(HistoricalPrice.id))
        .group_by(HistoricalPrice.local_agent_id)
        .all()
    )
    lowest_counts = dict(
        db.query(HistoricalPrice.local_agent_id, func.count(HistoricalPrice.id))
        .filter(HistoricalPrice.is_lowest_in_tender.is_(True))
        .group_by(HistoricalPrice.local_agent_id)
        .all()
    )

    out = []
    for a in agents:
        c = CompetitorOut.model_validate(a)
        c.bid_count = int(counts.get(a.id, 0))
        c.lowest_count = int(lowest_counts.get(a.id, 0))
        out.append(c)
    return out


@router.get("/{competitor_id}", response_model=CompetitorOut)
def get_competitor(competitor_id: UUID, db: Session = Depends(get_db)):
    agent = db.query(LocalAgent).filter(LocalAgent.id == competitor_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Competitor not found")
    c = CompetitorOut.model_validate(agent)
    c.bid_count = (
        db.query(func.count(HistoricalPrice.id))
        .filter(HistoricalPrice.local_agent_id == competitor_id)
        .scalar()
        or 0
    )
    c.lowest_count = (
        db.query(func.count(HistoricalPrice.id))
        .filter(
            HistoricalPrice.local_agent_id == competitor_id,
            HistoricalPrice.is_lowest_in_tender.is_(True),
        )
        .scalar()
        or 0
    )
    return c


@router.get("/{competitor_id}/history", response_model=list[CompetitorHistoryRow])
def competitor_history(competitor_id: UUID, db: Session = Depends(get_db)):
    agent = db.query(LocalAgent).filter(LocalAgent.id == competitor_id).first()
    if not agent:
        raise HTTPException(status_code=404, detail="Competitor not found")

    rows = (
        db.query(HistoricalPrice, Item, Tender)
        .outerjoin(Item, Item.id == HistoricalPrice.item_id)
        .outerjoin(Tender, Tender.id == HistoricalPrice.tender_id)
        .filter(HistoricalPrice.local_agent_id == competitor_id)
        .order_by(HistoricalPrice.created_at.desc())
        .all()
    )

    item_ids = list({hp.item_id for hp, _, _ in rows if hp.item_id})
    stats = get_price_stats_bulk(db, item_ids)

    out: list[CompetitorHistoryRow] = []
    for hp, item, tender in rows:
        lowest = stats.get(str(hp.item_id), {}).get("lowest") if hp.item_id else None
        price = float(hp.unit_price_lkr) if hp.unit_price_lkr is not None else None
        diff = None
        if price is not None and lowest:
            diff = round((price - lowest) / lowest * 100, 2)
        out.append(
            CompetitorHistoryRow(
                item_id=hp.item_id,
                item_name=item.canonical_name if item else (hp.raw_item_name or ""),
                tender_reference=tender.reference if tender else None,
                unit_price_lkr=price,
                currency=hp.currency,
                unit_price=float(hp.unit_price) if hp.unit_price is not None else None,
                item_lowest_lkr=lowest,
                diff_pct=diff,
                is_lowest_in_tender=hp.is_lowest_in_tender,
            )
        )
    return out
