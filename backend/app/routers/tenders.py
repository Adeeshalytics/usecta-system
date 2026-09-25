from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user, require_admin
from app.models.price import TenderItem
from app.models.tender import BidBond, Tender
from app.models.user import User
from app.schemas.tender import (
    BidBondCreate,
    BidBondOut,
    BidSecurity,
    BidSecurityItem,
    BidSecurityUpdate,
    TenderCreate,
    TenderDetail,
    TenderOut,
    TenderUpdate,
)
from app.services import tender_delete

router = APIRouter(
    prefix="/api/tenders",
    tags=["tenders"],
    dependencies=[Depends(get_current_user)],
)


def _get_tender(tender_id: UUID, db: Session) -> Tender:
    tender = db.query(Tender).filter(Tender.id == tender_id).first()
    if not tender:
        raise HTTPException(status_code=404, detail="Tender not found")
    return tender


@router.get("", response_model=list[TenderOut])
def list_tenders(
    status: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = db.query(Tender)
    if status:
        q = q.filter(Tender.status == status)
    return q.order_by(Tender.closing_date.asc().nullslast()).all()


@router.post("", response_model=TenderOut, status_code=201)
def create_tender(body: TenderCreate, db: Session = Depends(get_db)):
    if db.query(Tender).filter(Tender.reference == body.reference).first():
        raise HTTPException(status_code=400, detail="Tender reference already exists")
    data = body.model_dump()
    if data["tender_type"] is None:
        data["tender_type"] = "spmc" if body.reference.strip().upper().startswith("SPMC") else "private"
    tender = Tender(**data)
    db.add(tender)
    db.commit()
    db.refresh(tender)
    return tender


@router.get("/{tender_id}", response_model=TenderDetail)
def get_tender(tender_id: UUID, db: Session = Depends(get_db)):
    return _get_tender(tender_id, db)


@router.patch("/{tender_id}", response_model=TenderOut)
def update_tender(
    tender_id: UUID, body: TenderUpdate, db: Session = Depends(get_db)
):
    tender = _get_tender(tender_id, db)
    data = body.model_dump(exclude_unset=True)
    if data.get("tender_type", "") is None:
        data.pop("tender_type")
    if "reference" in data and data["reference"] != tender.reference:
        if db.query(Tender).filter(Tender.reference == data["reference"]).first():
            raise HTTPException(
                status_code=400, detail="Tender reference already exists"
            )
    for k, v in data.items():
        setattr(tender, k, v)
    db.commit()
    db.refresh(tender)
    return tender


@router.delete("/{tender_id}", status_code=204)
def delete_tender(tender_id: UUID, confirm: str = Query(..., description="The tender reference, typed to confirm"),
                  _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Permanently delete a tender and everything under it (admins only)."""
    tender = _get_tender(tender_id, db)
    if confirm.strip() != tender.reference:
        raise HTTPException(status_code=422, detail="Type the tender reference exactly to confirm")
    tender_delete.delete(db, tender)


@router.get("/{tender_id}/delete-summary")
def delete_summary(tender_id: UUID, db: Session = Depends(get_db)) -> dict[str, int]:
    """What deleting this tender would remove."""
    return tender_delete.summary(db, _get_tender(tender_id, db))


# ---- Bid bonds ----


@router.get("/{tender_id}/bid-bonds", response_model=list[BidBondOut])
def list_bid_bonds(tender_id: UUID, db: Session = Depends(get_db)):
    _get_tender(tender_id, db)
    return db.query(BidBond).filter(BidBond.tender_id == tender_id).all()


@router.post("/{tender_id}/bid-bonds", response_model=BidBondOut, status_code=201)
def add_bid_bond(
    tender_id: UUID, body: BidBondCreate, db: Session = Depends(get_db)
):
    _get_tender(tender_id, db)
    bond = BidBond(tender_id=tender_id, **body.model_dump())
    db.add(bond)
    db.commit()
    db.refresh(bond)
    return bond


# ---- bid security (bid bonds per item) ----
def _bid_security(db: Session, tender_id: UUID) -> BidSecurity:
    rows = (
        db.query(TenderItem)
        .filter(TenderItem.tender_id == tender_id)
        .order_by(TenderItem.item_number.asc().nullslast(), TenderItem.created_at)
        .all()
    )
    items = [
        BidSecurityItem(
            id=ti.id, item_number=ti.item_number, name=ti.raw_item_name or f"Item {ti.item_number}",
            amount=float(ti.bid_security_amount) if ti.bid_security_amount is not None else None,
            selected=ti.bid_bond_selected,
        )
        for ti in rows
    ]
    total = sum(i.amount or 0 for i in items if i.selected)
    return BidSecurity(items=items, selected_total=round(total, 2))


@router.get("/{tender_id}/bid-security", response_model=BidSecurity)
def get_bid_security(tender_id: UUID, db: Session = Depends(get_db)):
    _get_tender(tender_id, db)
    return _bid_security(db, tender_id)


@router.patch("/{tender_id}/bid-security/{item_id}", response_model=BidSecurity)
def update_bid_security(tender_id: UUID, item_id: UUID, body: BidSecurityUpdate, db: Session = Depends(get_db)):
    if (_get_tender(tender_id, db).tender_type or "spmc") != "spmc":
        raise HTTPException(status_code=409, detail="Private tenders have no bid bonds")
    ti = db.query(TenderItem).filter(TenderItem.id == item_id, TenderItem.tender_id == tender_id).first()
    if not ti:
        raise HTTPException(status_code=404, detail="Tender item not found")
    data = body.model_dump(exclude_unset=True)
    if "selected" in data and data["selected"] is not None:
        ti.bid_bond_selected = data["selected"]
    if "amount" in data:
        if data["amount"] is not None and data["amount"] < 0:
            raise HTTPException(status_code=422, detail="Amount can't be negative")
        ti.bid_security_amount = data["amount"]
    db.commit()
    return _bid_security(db, tender_id)
