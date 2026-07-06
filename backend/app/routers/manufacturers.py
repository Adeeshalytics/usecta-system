from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.manufacturer import Manufacturer
from app.models.trader import Trader, TraderManufacturer
from app.schemas.manufacturer import (
    ManufacturerCreate,
    ManufacturerOut,
    ManufacturerUpdate,
)
from app.schemas.trader import TraderOut

router = APIRouter(
    prefix="/api/manufacturers",
    tags=["manufacturers"],
    dependencies=[Depends(get_current_user)],
)


def _get(mid: UUID, db: Session) -> Manufacturer:
    m = db.query(Manufacturer).filter(Manufacturer.id == mid).first()
    if not m:
        raise HTTPException(status_code=404, detail="Manufacturer not found")
    return m


@router.get("", response_model=list[ManufacturerOut])
def list_manufacturers(
    q: str | None = Query(default=None),
    gmp_status: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Manufacturer)
    if q:
        query = query.filter(Manufacturer.name.ilike(f"%{q}%"))
    if gmp_status:
        query = query.filter(Manufacturer.gmp_status == gmp_status)
    return query.order_by(Manufacturer.name).all()


@router.post("", response_model=ManufacturerOut, status_code=201)
def create_manufacturer(body: ManufacturerCreate, db: Session = Depends(get_db)):
    m = Manufacturer(**body.model_dump())
    db.add(m)
    db.commit()
    db.refresh(m)
    return m


@router.get("/{manufacturer_id}", response_model=ManufacturerOut)
def get_manufacturer(manufacturer_id: UUID, db: Session = Depends(get_db)):
    return _get(manufacturer_id, db)


@router.patch("/{manufacturer_id}", response_model=ManufacturerOut)
def update_manufacturer(
    manufacturer_id: UUID, body: ManufacturerUpdate, db: Session = Depends(get_db)
):
    m = _get(manufacturer_id, db)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    db.commit()
    db.refresh(m)
    return m


@router.get("/{manufacturer_id}/traders", response_model=list[TraderOut])
def linked_traders(manufacturer_id: UUID, db: Session = Depends(get_db)):
    _get(manufacturer_id, db)
    trader_ids = [
        row[0]
        for row in db.query(TraderManufacturer.trader_id)
        .filter(TraderManufacturer.manufacturer_id == manufacturer_id)
        .all()
    ]
    if not trader_ids:
        return []
    return db.query(Trader).filter(Trader.id.in_(trader_ids)).all()
