import re
from collections import defaultdict
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Integer, cast, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item
from app.models.price import ExchangeRate, HistoricalPrice, LocalAgent, TenderItem
from app.models.tender import BidSubmission, BidSubmissionItem, Tender
from app.services.analytics_refresh import refresh_item_price_stats
from app.services.benchmarks import get_price_stats

router = APIRouter(
    prefix="/api/analytics",
    tags=["analytics"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/price-benchmark/{item_id}")
def price_benchmark(item_id: UUID, db: Session = Depends(get_db)):
    stats = get_price_stats(db, item_id)
    if not stats:
        raise HTTPException(status_code=404, detail="No benchmark data for item")
    return stats


@router.post("/refresh")
def refresh(db: Session = Depends(get_db)):
    refresh_item_price_stats(db)
    return {"status": "refreshed"}


@router.get("/competitor-matrix")
def competitor_matrix(db: Session = Depends(get_db)):
    """Local agent x item-category grid of bid counts and lowest-price counts."""
    rows = (
        db.query(
            LocalAgent.id,
            LocalAgent.name,
            func.coalesce(Item.category, "Uncategorised").label("category"),
            func.count(HistoricalPrice.id).label("bids"),
            func.sum(cast(HistoricalPrice.is_lowest_in_tender, Integer)).label("lowest"),
        )
        .join(HistoricalPrice, HistoricalPrice.local_agent_id == LocalAgent.id)
        .outerjoin(Item, Item.id == HistoricalPrice.item_id)
        .group_by(LocalAgent.id, LocalAgent.name, "category")
        .all()
    )
    agents: dict = {}
    categories: set = set()
    data = []
    for aid, name, category, bids, lowest in rows:
        agents[str(aid)] = name
        categories.add(category)
        data.append(
            {
                "agent_id": str(aid),
                "agent_name": name,
                "category": category,
                "bids": int(bids or 0),
                "lowest": int(lowest or 0),
            }
        )
    return {
        "agents": [{"id": k, "name": v} for k, v in agents.items()],
        "categories": sorted(categories),
        "data": data,
    }


def _tender_seq(ref: str | None):
    """Sort key from a reference like SPMC/02/2025 -> (year, number)."""
    m = re.search(r"/(\d+)/(\d+)", ref or "")
    return (int(m.group(2)), int(m.group(1))) if m else (9999, 9999)


@router.get("/price-trends")
def price_trends(min_tenders: int = 2, db: Session = Depends(get_db)):
    """Lowest LKR price per item per tender, for the dashboard fluctuation chart.

    Only items that appear in >= min_tenders distinct tenders are returned.
    """
    rows = (
        db.query(
            HistoricalPrice.item_id,
            HistoricalPrice.tender_id,
            func.min(HistoricalPrice.unit_price_lkr),
        )
        .filter(
            HistoricalPrice.item_id.isnot(None),
            HistoricalPrice.unit_price_lkr.isnot(None),
        )
        .group_by(HistoricalPrice.item_id, HistoricalPrice.tender_id)
        .all()
    )
    tenders = {t.id: t.reference for t in db.query(Tender).all()}
    items = {i.id: i.canonical_name for i in db.query(Item).all()}

    # Latest USD->LKR rate, to also expose a USD-equivalent line.
    usd_row = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.from_currency == "USD", ExchangeRate.to_currency == "LKR")
        .order_by(ExchangeRate.rate_date.desc())
        .first()
    )
    usd_rate = float(usd_row.rate) if usd_row else None

    per_item: dict = defaultdict(dict)
    refs_present: set = set()
    for item_id, tender_id, low in rows:
        ref = tenders.get(tender_id)
        if not ref:
            continue
        per_item[item_id][ref] = round(float(low), 2)
        refs_present.add(ref)

    ordered_refs = sorted(refs_present, key=_tender_seq)

    out = []
    for item_id, pts in per_item.items():
        if len(pts) < min_tenders:
            continue
        series = [
            {
                "tender": r,
                "lowest_lkr": pts[r],
                "lowest_usd": round(pts[r] / usd_rate, 2) if usd_rate else None,
            }
            for r in ordered_refs
            if r in pts
        ]
        first, last = series[0]["lowest_lkr"], series[-1]["lowest_lkr"]
        change_pct = round((last - first) / first * 100, 1) if first else None
        out.append(
            {
                "item_id": str(item_id),
                "item_name": items.get(item_id, ""),
                "points": series,
                "change_pct": change_pct,
            }
        )
    # Most tender coverage first, then biggest absolute mover — so the default
    # selected item spans the full timeline (incl. the latest tender).
    out.sort(key=lambda x: (-len(x["points"]), -abs(x["change_pct"] or 0)))
    return {"tenders": ordered_refs, "items": out, "usd_rate": usd_rate}


@router.get("/win-loss")
def win_loss(db: Session = Depends(get_db)):
    counts = {"won": 0, "lost": 0, "no_award": 0, "partial": 0, "pending": 0}
    rows = (
        db.query(BidSubmissionItem.outcome, func.count(BidSubmissionItem.id))
        .group_by(BidSubmissionItem.outcome)
        .all()
    )
    for outcome, n in rows:
        key = outcome if outcome in counts else "pending"
        counts[key] += int(n)
    return counts


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    return {
        "items_tracked": db.query(func.count(Item.id)).scalar() or 0,
        "historical_records": db.query(func.count(HistoricalPrice.id)).scalar() or 0,
        "active_tenders": db.query(func.count(Tender.id))
        .filter(Tender.status == "active")
        .scalar()
        or 0,
        "local_agents": db.query(func.count(LocalAgent.id)).scalar() or 0,
        "workspace_items": db.query(func.count(TenderItem.id)).scalar() or 0,
    }
