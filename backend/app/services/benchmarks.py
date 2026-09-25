"""Read price benchmarks from the item_price_stats materialized view.

Per the design, all lowest/average/highest reads go through this view — never
aggregate historical_prices at query time.
"""
from datetime import datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.price import HistoricalPrice, LocalAgent
from app.models.tender import Tender


def get_price_stats(db: Session, item_id: UUID) -> dict | None:
    row = db.execute(
        text(
            "SELECT item_id, lowest, average, highest, records, lowest_price_detail "
            "FROM item_price_stats WHERE item_id = :iid"
        ),
        {"iid": str(item_id)},
    ).mappings().first()
    if not row:
        return None
    return {
        "item_id": str(row["item_id"]),
        "lowest": float(row["lowest"]) if row["lowest"] is not None else None,
        "average": float(row["average"]) if row["average"] is not None else None,
        "highest": float(row["highest"]) if row["highest"] is not None else None,
        "records": int(row["records"]) if row["records"] is not None else 0,
        "lowest_price_detail": row["lowest_price_detail"],
    }


def get_price_stats_bulk(db: Session, item_ids: list[UUID]) -> dict[str, dict]:
    if not item_ids:
        return {}
    rows = db.execute(
        text(
            "SELECT item_id, lowest, average, highest, records, lowest_price_detail "
            "FROM item_price_stats WHERE item_id::text = ANY(:ids)"
        ),
        {"ids": [str(i) for i in item_ids]},
    ).mappings().all()
    out: dict[str, dict] = {}
    for row in rows:
        out[str(row["item_id"])] = {
            "item_id": str(row["item_id"]),
            "lowest": float(row["lowest"]) if row["lowest"] is not None else None,
            "average": float(row["average"]) if row["average"] is not None else None,
            "highest": float(row["highest"]) if row["highest"] is not None else None,
            "records": int(row["records"]) if row["records"] is not None else 0,
            "lowest_price_detail": row["lowest_price_detail"],
        }
    return out


def previous_tender_lowest(db: Session, tender: Tender, item_ids: list) -> dict:
    """item_id -> the lowest bid in the most recent earlier tender that priced it."""
    if not item_ids:
        return {}
    q = (
        db.query(HistoricalPrice, Tender, LocalAgent)
        .join(Tender, Tender.id == HistoricalPrice.tender_id)
        .outerjoin(LocalAgent, LocalAgent.id == HistoricalPrice.local_agent_id)
        .filter(HistoricalPrice.item_id.in_(item_ids), HistoricalPrice.unit_price_lkr.isnot(None),
                Tender.id != tender.id)
    )
    if tender.closing_date:
        q = q.filter(Tender.closing_date < tender.closing_date)
    latest: dict = {}  # item_id -> (tender sort key, lowest row)
    for hp, t, agent in q:
        key = (t.closing_date or datetime.min, t.reference)
        cur = latest.get(hp.item_id)
        if cur is None or key > cur[0] or (key == cur[0] and hp.unit_price_lkr < cur[1][0].unit_price_lkr):
            latest[hp.item_id] = (key, (hp, t, agent))
    return {
        item_id: {
            "tender_reference": t.reference,
            "price_original": float(hp.unit_price) if hp.unit_price is not None else None,
            "currency": hp.currency,
            "price_lkr": float(hp.unit_price_lkr),
            "local_agent_name": agent.name if agent else hp.local_agent_raw,
        }
        for item_id, (_, (hp, t, agent)) in latest.items()
    }
