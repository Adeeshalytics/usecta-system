"""My Bids: USECTA's bid price per tender item (staff only; guard applied in app.main)."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import case
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_staff
from app.models.bid import ItemBid
from app.models.portal import STAGE2_STATUSES, SupplierOffer
from app.models.price import TenderItem, TraderQuote
from app.models.tender import Tender
from app.models.user import User
from app.schemas.bids import BidDefaults, BidRowUpdate, BidSheet, BidTenderSummary
from app.services import bids as svc

router = APIRouter(prefix="/api/bids", tags=["bids"])


def _tender(db: Session, tender_id: UUID) -> Tender:
    t = db.query(Tender).filter(Tender.id == tender_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tender not found")
    return t


@router.get("", response_model=list[BidTenderSummary])
def list_bids(db: Session = Depends(get_db)):
    """Every tender with items: active first, then newest."""
    tenders = (
        db.query(Tender)
        .filter(Tender.id.in_(db.query(TenderItem.tender_id)))
        .order_by(case((Tender.status == "active", 0), else_=1), Tender.closing_date.desc().nullslast())
        .all()
    )
    return [svc.summary(db, t) for t in tenders]


@router.get("/{tender_id}", response_model=BidSheet)
def get_sheet(tender_id: UUID, db: Session = Depends(get_db)):
    return svc.build_sheet(db, _tender(db, tender_id))


@router.patch("/{tender_id}", response_model=BidSheet)
def update_defaults(tender_id: UUID, body: BidDefaults, db: Session = Depends(get_db)):
    t = _tender(db, tender_id)
    data = body.model_dump(exclude_unset=True)
    if "default_margin_pct" in data:
        t.default_margin_pct = data["default_margin_pct"]
    item_ids = db.query(TenderItem.id).filter(TenderItem.tender_id == t.id)
    if body.apply_to_all:
        db.query(ItemBid).filter(ItemBid.tender_item_id.in_(item_ids)).update(
            {ItemBid.margin_pct: None}, synchronize_session=False)
    db.flush()
    if body.bid_on_priced:
        priced = [r.tender_item_id for r in svc.build_sheet(db, t).rows if r.bid_price is not None]
        if priced:
            db.query(TenderItem).filter(TenderItem.id.in_(priced)).update(
                {TenderItem.bid_bond_selected: True}, synchronize_session=False)
    db.commit()
    return svc.build_sheet(db, t)


@router.patch("/{tender_id}/items/{item_id}", response_model=BidSheet)
def update_item(tender_id: UUID, item_id: UUID, body: BidRowUpdate,
                staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    t = _tender(db, tender_id)
    ti = db.query(TenderItem).filter(TenderItem.id == item_id, TenderItem.tender_id == t.id).first()
    if not ti:
        raise HTTPException(status_code=404, detail="Tender item not found")
    data = body.model_dump(exclude_unset=True)
    b = db.query(ItemBid).filter(ItemBid.tender_item_id == ti.id).first()
    if not b:
        b = ItemBid(tender_item_id=ti.id)
        db.add(b)

    source = data.get("source")
    if source == "auto":
        b.source = b.supplier_offer_id = b.trader_quote_id = None
    elif source == "portal":
        ok = db.query(SupplierOffer.id).filter(
            SupplierOffer.id == data.get("supplier_offer_id"), SupplierOffer.tender_item_id == ti.id,
            SupplierOffer.status.in_(STAGE2_STATUSES)).first()
        if not ok:
            raise HTTPException(status_code=422, detail="Choose an accepted offer for this item")
        b.source, b.supplier_offer_id, b.trader_quote_id = "portal", data["supplier_offer_id"], None
    elif source == "workspace":
        ok = db.query(TraderQuote.id).filter(
            TraderQuote.id == data.get("trader_quote_id"), TraderQuote.tender_item_id == ti.id).first()
        if not ok:
            raise HTTPException(status_code=422, detail="Choose a trader quote for this item")
        b.source, b.trader_quote_id, b.supplier_offer_id = "workspace", data["trader_quote_id"], None
    elif source == "manual":
        b.source, b.supplier_offer_id, b.trader_quote_id = "manual", None, None
        b.currency = b.currency or "USD"

    # Hand-entered price details (only used while the source is "manual").
    if "supplier_price" in data:
        b.supplier_price = data["supplier_price"]
    if "currency" in data:
        b.currency = (data["currency"] or "USD").upper()
    if "supplier_name" in data:
        b.supplier_name = (data["supplier_name"] or "").strip() or None
    if "margin_pct" in data:
        b.margin_pct = data["margin_pct"]
    if "notes" in data:
        b.notes = (data["notes"] or "").strip() or None
    if data.get("bidding") is not None:
        ti.bid_bond_selected = data["bidding"]
    b.updated_by = staff.id
    db.commit()
    return svc.build_sheet(db, t)
