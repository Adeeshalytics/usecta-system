import re
from collections import defaultdict
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy import Integer, cast, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item
from app.models.manufacturer import Manufacturer
from app.models.price import HistoricalPrice, LocalAgent, TenderItem
from app.models.tender import BidSubmission, BidSubmissionItem, Tender
from app.models.trader import Trader
from app.services.analytics_refresh import refresh_item_price_stats
from app.services.benchmarks import get_price_stats
from app.services.usd import current_usd_rate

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
def price_trends(min_tenders: int = 1, db: Session = Depends(get_db)):
    """Lowest USD price per item per tender (as quoted), for the dashboard chart.

    Each point also lists every price recorded in that tender, lowest first, for
    the chart's hover card. Items priced in fewer than min_tenders distinct
    tenders are left out; items come back in alphabetical order.
    """
    rows = (
        db.query(
            HistoricalPrice.item_id, HistoricalPrice.tender_id, HistoricalPrice.unit_price, HistoricalPrice.currency,
            HistoricalPrice.unit_price_usd, HistoricalPrice.unit_price_lkr, HistoricalPrice.local_agent_raw,
            HistoricalPrice.manufacturer_raw, HistoricalPrice.trader_raw,
            LocalAgent.name.label("agent"), Manufacturer.name.label("manufacturer"), Trader.company_name.label("trader"),
        )
        .outerjoin(LocalAgent, LocalAgent.id == HistoricalPrice.local_agent_id)
        .outerjoin(Manufacturer, Manufacturer.id == HistoricalPrice.manufacturer_id)
        .outerjoin(Trader, Trader.id == HistoricalPrice.trader_id)
        .filter(
            HistoricalPrice.item_id.isnot(None),
            HistoricalPrice.unit_price_usd.isnot(None),
        )
        .all()
    )
    tenders = dict(db.query(Tender.id, Tender.reference).tuples())
    items = dict(db.query(Item.id, Item.canonical_name).tuples())

    per_item: dict = defaultdict(lambda: defaultdict(list))  # item -> tender ref -> prices
    refs_present: set = set()
    for r in rows:
        ref = tenders.get(r.tender_id)
        if not ref:
            continue

        agent_name = r.agent or r.local_agent_raw or None
        if agent_name and not agent_name.strip():
            agent_name = None

        mfr_name = r.manufacturer or r.manufacturer_raw or None
        if mfr_name and not mfr_name.strip():
            mfr_name = None

        trader_name = r.trader or r.trader_raw or None
        if trader_name and not trader_name.strip():
            trader_name = None

        display_name = mfr_name or trader_name or agent_name

        per_item[r.item_id][ref].append(
            {
                "local_agent": agent_name,
                "manufacturer": mfr_name,
                "trader": trader_name,
                "display_name": display_name,
                "price": float(r.unit_price) if r.unit_price is not None else None,
                "currency": r.currency,
                # USD as quoted; LKR as recorded, for reference.
                "price_usd": round(float(r.unit_price_usd), 2),
                "price_lkr": round(float(r.unit_price_lkr), 2) if r.unit_price_lkr is not None else None,
            }
        )
        refs_present.add(ref)

    ordered_refs = sorted(refs_present, key=_tender_seq)

    out = []
    for item_id, by_ref in per_item.items():
        if len(by_ref) < min_tenders:
            continue
        series = []
        for ref in ordered_refs:
            if ref not in by_ref:
                continue
            prices = sorted(by_ref[ref], key=lambda p: p["price_usd"])
            series.append(
                {
                    "tender": ref,
                    "lowest_usd": prices[0]["price_usd"],
                    "lowest_lkr": prices[0]["price_lkr"],
                    "prices": prices,
                }
            )
        first, last = series[0]["lowest_usd"], series[-1]["lowest_usd"]  # change in USD
        change_pct = round((last - first) / first * 100, 1) if first and len(series) > 1 else None
        out.append(
            {
                "item_id": str(item_id),
                "item_name": items.get(item_id, ""),
                "points": series,
                "change_pct": change_pct,
            }
        )
    out.sort(key=lambda x: x["item_name"].casefold())
    # Already plain JSON values: sent as they are, without FastAPI's slow per-value conversion.
    return JSONResponse({"tenders": ordered_refs, "items": out, "usd_rate": current_usd_rate(db)})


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
