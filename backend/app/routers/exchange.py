from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.price import ExchangeRate
from app.schemas.exchange import ExchangeRateCreate, ExchangeRateOut

router = APIRouter(
    prefix="/api/exchange-rates",
    tags=["exchange"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/latest", response_model=list[ExchangeRateOut])
def latest_rates(db: Session = Depends(get_db)):
    """Latest rate per from_currency (to LKR)."""
    rows = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.to_currency == "LKR")
        .order_by(ExchangeRate.from_currency, ExchangeRate.rate_date.desc())
        .all()
    )
    seen: set[str] = set()
    out: list[ExchangeRate] = []
    for r in rows:
        if r.from_currency not in seen:
            seen.add(r.from_currency)
            out.append(r)
    return out


@router.get("", response_model=list[ExchangeRateOut])
def list_rates(db: Session = Depends(get_db)):
    return (
        db.query(ExchangeRate)
        .order_by(ExchangeRate.rate_date.desc(), ExchangeRate.from_currency)
        .all()
    )


@router.post("", response_model=ExchangeRateOut, status_code=201)
def add_rate(body: ExchangeRateCreate, db: Session = Depends(get_db)):
    rate = ExchangeRate(
        from_currency=body.from_currency.upper(),
        to_currency=body.to_currency.upper(),
        rate=body.rate,
        rate_date=body.rate_date,
    )
    db.add(rate)
    db.commit()
    db.refresh(rate)
    return rate
