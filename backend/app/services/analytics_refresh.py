"""Refresh the item_price_stats materialized view.

Call after every historical price import. Uses CONCURRENTLY (non-blocking) when
possible; falls back to a plain refresh when the view has never been populated
(CONCURRENTLY requires at least one prior non-concurrent refresh + unique index).
"""
from sqlalchemy import text
from sqlalchemy.orm import Session


def refresh_item_price_stats(db: Session) -> None:
    try:
        db.execute(
            text("REFRESH MATERIALIZED VIEW CONCURRENTLY item_price_stats")
        )
        db.commit()
    except Exception:
        db.rollback()
        db.execute(text("REFRESH MATERIALIZED VIEW item_price_stats"))
        db.commit()
