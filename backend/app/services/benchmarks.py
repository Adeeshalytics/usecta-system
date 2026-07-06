"""Read price benchmarks from the item_price_stats materialized view.

Per the design, all lowest/average/highest reads go through this view — never
aggregate historical_prices at query time.
"""
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session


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
