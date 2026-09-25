from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.price import ExchangeRate
from app.schemas.exchange import ExchangeRateCreate, ExchangeRateOut, RefreshResult
from app.services import fx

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
    """A hand-entered rate (e.g. the bank's rate) replaces any rate for that day."""
    frm, to = body.from_currency.upper(), body.to_currency.upper()
    rate = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.from_currency == frm, ExchangeRate.to_currency == to,
                ExchangeRate.rate_date == body.rate_date)
        .first()
    )
    if not rate:
        rate = ExchangeRate(from_currency=frm, to_currency=to, rate_date=body.rate_date)
        db.add(rate)
    rate.rate, rate.source = body.rate, "manual"
    db.commit()
    db.refresh(rate)
    return rate


@router.post("/refresh", response_model=RefreshResult)
def refresh_rates(db: Session = Depends(get_db)):
    """Fetch today's rates from the internet now (also runs weekly on its own)."""
    try:
        source, day, added = fx.update_rates(db)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    return RefreshResult(source=source, rate_date=day, added=added)
