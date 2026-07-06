from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.tender import BidBond, Tender
from app.models.user import User
from app.schemas.tender import (
    BidBondCreate,
    BidBondOut,
    TenderCreate,
    TenderDetail,
    TenderOut,
    TenderUpdate,
)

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
    tender = Tender(**body.model_dump())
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
def delete_tender(tender_id: UUID, db: Session = Depends(get_db)):
    tender = _get_tender(tender_id, db)
    db.delete(tender)
    db.commit()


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
