from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.manufacturer import Manufacturer
from app.models.price import TenderItem, TraderQuote
from app.models.tender import Tender
from app.models.trader import Trader, TraderManufacturer
from app.schemas.trader import (
    QuoteHistoryRow,
    TraderCreate,
    TraderDetail,
    TraderManufacturerLink,
    TraderOut,
    TraderUpdate,
)
from app.services import performance_scorer

router = APIRouter(
    prefix="/api/traders",
    tags=["traders"],
    dependencies=[Depends(get_current_user)],
)


def _get(trader_id: UUID, db: Session) -> Trader:
    trader = db.query(Trader).filter(Trader.id == trader_id).first()
    if not trader:
        raise HTTPException(status_code=404, detail="Trader not found")
    return trader


@router.get("", response_model=list[TraderOut])
def list_traders(q: str | None = Query(default=None), db: Session = Depends(get_db)):
    query = db.query(Trader)
    if q:
        query = query.filter(Trader.company_name.ilike(f"%{q}%"))
    return query.order_by(Trader.company_name).all()


@router.post("", response_model=TraderOut, status_code=201)
def create_trader(body: TraderCreate, db: Session = Depends(get_db)):
    trader = Trader(**body.model_dump())
    db.add(trader)
    db.commit()
    db.refresh(trader)
    return trader


@router.get("/{trader_id}", response_model=TraderDetail)
def get_trader(trader_id: UUID, db: Session = Depends(get_db)):
    trader = _get(trader_id, db)

    # Linked manufacturers.
    mfr_ids = [
        row[0]
        for row in db.query(TraderManufacturer.manufacturer_id)
        .filter(TraderManufacturer.trader_id == trader_id)
        .all()
    ]
    mfrs = (
        db.query(Manufacturer).filter(Manufacturer.id.in_(mfr_ids)).all()
        if mfr_ids
        else []
    )

    # Quote history.
    rows = (
        db.query(TraderQuote, TenderItem, Tender)
        .join(TenderItem, TenderItem.id == TraderQuote.tender_item_id)
        .join(Tender, Tender.id == TenderItem.tender_id)
        .filter(TraderQuote.trader_id == trader_id)
        .order_by(TraderQuote.created_at.desc())
        .all()
    )
    history = [
        QuoteHistoryRow(
            id=q.id,
            tender_reference=t.reference,
            item_name=ti.raw_item_name,
            unit_price=float(q.unit_price) if q.unit_price is not None else None,
            currency=q.currency,
            unit_price_lkr=float(q.unit_price_lkr)
            if q.unit_price_lkr is not None
            else None,
            your_bid_price_lkr=float(q.your_bid_price_lkr)
            if q.your_bid_price_lkr is not None
            else None,
            selected=q.selected,
            quote_date=q.quote_date.isoformat() if q.quote_date else None,
        )
        for q, ti, t in rows
    ]

    detail = TraderDetail.model_validate(trader)
    detail.manufacturers = [
        TraderManufacturerLink.model_validate(m) for m in mfrs
    ]
    detail.quote_history = history
    return detail


@router.patch("/{trader_id}", response_model=TraderOut)
def update_trader(trader_id: UUID, body: TraderUpdate, db: Session = Depends(get_db)):
    trader = _get(trader_id, db)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(trader, k, v)
    db.commit()
    db.refresh(trader)
    return trader


@router.get("/{trader_id}/score", response_model=TraderOut)
def recalc_score(trader_id: UUID, db: Session = Depends(get_db)):
    _get(trader_id, db)
    trader = performance_scorer.recalculate(db, trader_id)
    return trader


@router.post("/{trader_id}/manufacturers/{manufacturer_id}", status_code=201)
def link_manufacturer(
    trader_id: UUID, manufacturer_id: UUID, db: Session = Depends(get_db)
):
    _get(trader_id, db)
    if not db.query(Manufacturer).filter(Manufacturer.id == manufacturer_id).first():
        raise HTTPException(status_code=404, detail="Manufacturer not found")
    exists = (
        db.query(TraderManufacturer)
        .filter(
            TraderManufacturer.trader_id == trader_id,
            TraderManufacturer.manufacturer_id == manufacturer_id,
        )
        .first()
    )
    if not exists:
        db.add(
            TraderManufacturer(
                trader_id=trader_id, manufacturer_id=manufacturer_id
            )
        )
        db.commit()
    return {"status": "linked"}


@router.delete(
    "/{trader_id}/manufacturers/{manufacturer_id}", status_code=204
)
def unlink_manufacturer(
    trader_id: UUID, manufacturer_id: UUID, db: Session = Depends(get_db)
):
    db.query(TraderManufacturer).filter(
        TraderManufacturer.trader_id == trader_id,
        TraderManufacturer.manufacturer_id == manufacturer_id,
    ).delete()
    db.commit()
