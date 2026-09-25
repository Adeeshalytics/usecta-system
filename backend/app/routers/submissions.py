from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.price import HistoricalPrice, TenderItem, TraderQuote
from app.models.tender import BidSubmission, BidSubmissionItem, Tender
from app.models.trader import Trader
from app.routers.historical import _recompute_lowest_flags
from app.schemas.submission import (
    OutcomeSummary,
    OutcomeUpdate,
    SubmissionCreate,
    SubmissionItemOut,
    SubmissionOut,
)
from app.services.analytics_refresh import refresh_item_price_stats
from app.services.entities import get_or_create_local_agent

from app.services.usd import usd_now

router = APIRouter(tags=["submissions"], dependencies=[Depends(get_current_user)])


def _get_tender(tender_id: UUID, db: Session) -> Tender:
    t = db.query(Tender).filter(Tender.id == tender_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tender not found")
    return t


def _serialize(sub: BidSubmission, db: Session) -> SubmissionOut:
    rows = []
    for it in sub.items:
        ti = (
            db.query(TenderItem).filter(TenderItem.id == it.tender_item_id).first()
            if it.tender_item_id
            else None
        )
        trader = (
            db.query(Trader).filter(Trader.id == it.trader_id).first()
            if it.trader_id
            else None
        )
        rows.append(
            SubmissionItemOut(
                id=it.id,
                tender_item_id=it.tender_item_id,
                item_name=ti.raw_item_name if ti else None,
                trader_id=it.trader_id,
                trader_name=trader.company_name if trader else None,
                final_bid_price_lkr=it.final_bid_price_lkr,
                outcome=it.outcome,
                awarded_price_lkr=it.awarded_price_lkr,
                awarded_agent_id=it.awarded_agent_id,
                notes=it.notes,
            )
        )
    return SubmissionOut(
        id=sub.id,
        tender_id=sub.tender_id,
        submitted_by=sub.submitted_by,
        submitted_at=sub.submitted_at,
        notes=sub.notes,
        items=rows,
    )


@router.get("/api/tenders/{tender_id}/submissions", response_model=list[SubmissionOut])
def list_submissions(tender_id: UUID, db: Session = Depends(get_db)):
    _get_tender(tender_id, db)
    subs = (
        db.query(BidSubmission)
        .filter(BidSubmission.tender_id == tender_id)
        .order_by(BidSubmission.created_at.desc())
        .all()
    )
    return [_serialize(s, db) for s in subs]


@router.post("/api/tenders/{tender_id}/submissions", response_model=SubmissionOut, status_code=201)
def create_submission(
    tender_id: UUID, body: SubmissionCreate, db: Session = Depends(get_db)
):
    _get_tender(tender_id, db)
    sub = BidSubmission(
        tender_id=tender_id,
        submitted_by=body.submitted_by,
        submitted_at=body.submitted_at,
        notes=body.notes,
    )
    db.add(sub)
    db.flush()

    items = body.items
    if not items:
        # Derive from tender items that have a selected quote.
        items = []
        tender_items = (
            db.query(TenderItem).filter(TenderItem.tender_id == tender_id).all()
        )
        for ti in tender_items:
            sel = (
                db.query(TraderQuote)
                .filter(
                    TraderQuote.tender_item_id == ti.id,
                    TraderQuote.selected.is_(True),
                )
                .first()
            )
            if sel:
                db.add(
                    BidSubmissionItem(
                        submission_id=sub.id,
                        tender_item_id=ti.id,
                        trader_id=sel.trader_id,
                        final_bid_price_lkr=sel.your_bid_price_lkr,
                    )
                )
                ti.status = "submitted"
    else:
        for i in items:
            db.add(
                BidSubmissionItem(
                    submission_id=sub.id,
                    tender_item_id=i.tender_item_id,
                    trader_id=i.trader_id,
                    final_bid_price_lkr=i.final_bid_price_lkr,
                )
            )
            ti = db.query(TenderItem).filter(TenderItem.id == i.tender_item_id).first()
            if ti:
                ti.status = "submitted"

    db.commit()
    db.refresh(sub)
    return _serialize(sub, db)


@router.patch("/api/submissions/items/{item_id}/outcome", response_model=SubmissionItemOut)
def record_outcome(
    item_id: UUID, body: OutcomeUpdate, db: Session = Depends(get_db)
):
    it = db.query(BidSubmissionItem).filter(BidSubmissionItem.id == item_id).first()
    if not it:
        raise HTTPException(status_code=404, detail="Submission item not found")
    if body.outcome not in ("won", "lost", "no_award", "partial"):
        raise HTTPException(status_code=400, detail="Invalid outcome")

    it.outcome = body.outcome
    it.awarded_price_lkr = body.awarded_price_lkr
    if body.notes is not None:
        it.notes = body.notes

    ti = (
        db.query(TenderItem).filter(TenderItem.id == it.tender_item_id).first()
        if it.tender_item_id
        else None
    )
    sub = db.query(BidSubmission).filter(BidSubmission.id == it.submission_id).first()

    fed_back = False
    # If lost/partial with an awarded competitor + price, feed into history so it
    # shows up in benchmarks and competitor intelligence.
    if (
        body.outcome in ("lost", "partial")
        and body.awarded_agent_name
        and body.awarded_price_lkr is not None
        and ti is not None
    ):
        agent = get_or_create_local_agent(db, body.awarded_agent_name)
        it.awarded_agent_id = agent.id if agent else None
        db.add(
            HistoricalPrice(
                tender_id=sub.tender_id if sub else None,
                item_id=ti.item_id,
                raw_item_name=ti.raw_item_name,
                quantity=ti.quantity,
                unit=ti.unit,
                standard=ti.standard,
                local_agent_id=agent.id if agent else None,
                local_agent_raw=body.awarded_agent_name,
                unit_price=body.awarded_price_lkr,
                currency="LKR",
                unit_price_lkr=body.awarded_price_lkr,
                exchange_rate_used=1,
                unit_price_usd=usd_now(db, body.awarded_price_lkr, "LKR", body.awarded_price_lkr),
                notes="Awarded price (from bid outcome)",
            )
        )
        fed_back = True

    db.commit()

    if fed_back and sub:
        _recompute_lowest_flags(db, sub.tender_id)
        db.commit()
        try:
            refresh_item_price_stats(db)
        except Exception:
            db.rollback()

    db.refresh(it)
    trader = db.query(Trader).filter(Trader.id == it.trader_id).first() if it.trader_id else None
    if it.trader_id:
        from app.services import performance_scorer

        performance_scorer.recalculate(db, it.trader_id)
    return SubmissionItemOut(
        id=it.id,
        tender_item_id=it.tender_item_id,
        item_name=ti.raw_item_name if ti else None,
        trader_id=it.trader_id,
        trader_name=trader.company_name if trader else None,
        final_bid_price_lkr=it.final_bid_price_lkr,
        outcome=it.outcome,
        awarded_price_lkr=it.awarded_price_lkr,
        awarded_agent_id=it.awarded_agent_id,
        notes=it.notes,
    )


@router.get("/api/tenders/{tender_id}/outcomes-summary", response_model=OutcomeSummary)
def outcomes_summary(tender_id: UUID, db: Session = Depends(get_db)):
    _get_tender(tender_id, db)
    items = (
        db.query(BidSubmissionItem)
        .join(BidSubmission, BidSubmission.id == BidSubmissionItem.submission_id)
        .filter(BidSubmission.tender_id == tender_id)
        .all()
    )
    counts = {"won": 0, "lost": 0, "no_award": 0, "partial": 0, "pending": 0}
    for it in items:
        key = it.outcome if it.outcome in counts else "pending"
        counts[key] += 1
    return OutcomeSummary(total=len(items), **counts)
