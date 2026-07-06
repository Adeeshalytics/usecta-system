"""Auto-calculate trader performance scores from available activity.

Recalculated on demand (not real-time): call after adding a quote, updating a
document status, or recording a submission outcome.

Note: a dedicated "quote request log" is not yet modelled, so response_rate is
derived from quote breadth within tenders the trader engaged in. Refine once a
request-log table exists.
"""
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.price import ItemDocument, TenderItem, TraderQuote
from app.models.tender import BidSubmissionItem
from app.models.trader import Trader


def _pct(num: int, den: int) -> float | None:
    if not den:
        return None
    return round(num / den * 100, 2)


def recalculate(db: Session, trader_id: UUID) -> Trader | None:
    trader = db.query(Trader).filter(Trader.id == trader_id).first()
    if not trader:
        return None

    total_quotes = (
        db.query(func.count(TraderQuote.id))
        .filter(TraderQuote.trader_id == trader_id)
        .scalar()
        or 0
    )
    selected_quotes = (
        db.query(func.count(TraderQuote.id))
        .filter(TraderQuote.trader_id == trader_id, TraderQuote.selected.is_(True))
        .scalar()
        or 0
    )

    # Price competitiveness: wins per submission using this trader; fall back to
    # how often their quotes were the selected one.
    submitted = (
        db.query(func.count(BidSubmissionItem.id))
        .filter(BidSubmissionItem.trader_id == trader_id)
        .scalar()
        or 0
    )
    won = (
        db.query(func.count(BidSubmissionItem.id))
        .filter(
            BidSubmissionItem.trader_id == trader_id,
            BidSubmissionItem.outcome.in_(["won", "partial"]),
        )
        .scalar()
        or 0
    )
    if submitted:
        price_competitiveness = _pct(won, submitted)
    else:
        price_competitiveness = _pct(selected_quotes, total_quotes)

    # Document punctuality: received/verified among requested docs.
    docs_requested = (
        db.query(func.count(ItemDocument.id))
        .filter(
            ItemDocument.trader_id == trader_id,
            ItemDocument.status != "not_requested",
        )
        .scalar()
        or 0
    )
    docs_ok = (
        db.query(func.count(ItemDocument.id))
        .filter(
            ItemDocument.trader_id == trader_id,
            ItemDocument.status.in_(["received", "verified"]),
        )
        .scalar()
        or 0
    )
    doc_punctuality = _pct(docs_ok, docs_requested)

    # Response breadth: tender items quoted vs items in tenders they engaged in.
    engaged_tenders = [
        row[0]
        for row in (
            db.query(TenderItem.tender_id)
            .join(TraderQuote, TraderQuote.tender_item_id == TenderItem.id)
            .filter(TraderQuote.trader_id == trader_id)
            .distinct()
            .all()
        )
    ]
    if engaged_tenders:
        items_in_tenders = (
            db.query(func.count(TenderItem.id))
            .filter(TenderItem.tender_id.in_(engaged_tenders))
            .scalar()
            or 0
        )
        items_quoted = (
            db.query(func.count(func.distinct(TraderQuote.tender_item_id)))
            .join(TenderItem, TenderItem.id == TraderQuote.tender_item_id)
            .filter(
                TraderQuote.trader_id == trader_id,
                TenderItem.tender_id.in_(engaged_tenders),
            )
            .scalar()
            or 0
        )
        response_rate = _pct(items_quoted, items_in_tenders)
    else:
        response_rate = None

    # Reliability: blended average of the metrics we have.
    parts = [
        p
        for p in (price_competitiveness, doc_punctuality, response_rate)
        if p is not None
    ]
    reliability = round(sum(parts) / len(parts), 2) if parts else None

    trader.response_rate = response_rate
    trader.doc_punctuality_rate = doc_punctuality
    trader.price_competitiveness_rate = price_competitiveness
    trader.reliability_score = reliability
    db.commit()
    db.refresh(trader)
    return trader
