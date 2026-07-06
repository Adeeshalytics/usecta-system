"""Exchange-rate lookup + LKR conversion helpers."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.price import ExchangeRate


def get_latest_rate(db: Session, from_currency: str, to_currency: str = "LKR"):
    """Return the most recent ExchangeRate row for a currency pair, or None."""
    from_currency = (from_currency or "").upper()
    to_currency = (to_currency or "LKR").upper()
    if from_currency == to_currency:
        return None  # 1:1, caller handles
    stmt = (
        select(ExchangeRate)
        .where(
            ExchangeRate.from_currency == from_currency,
            ExchangeRate.to_currency == to_currency,
        )
        .order_by(ExchangeRate.rate_date.desc())
        .limit(1)
    )
    return db.execute(stmt).scalars().first()


def convert_to_lkr(
    db: Session, amount: float | None, currency: str
) -> tuple[float | None, float | None]:
    """Convert an amount to LKR using the latest stored rate.

    Returns (amount_lkr, rate_used). If currency is LKR, rate is 1.0.
    If no rate is found for a foreign currency, returns (None, None).
    """
    if amount is None:
        return None, None
    currency = (currency or "").upper()
    if currency in ("LKR", ""):
        return round(float(amount), 4), 1.0
    rate_row = get_latest_rate(db, currency)
    if not rate_row:
        return None, None
    rate = float(rate_row.rate)
    return round(float(amount) * rate, 4), rate


def rate_map(db: Session, to_currency: str = "LKR") -> dict[str, float]:
    """Latest rate per from_currency, for building comparison responses."""
    rows = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.to_currency == to_currency.upper())
        .order_by(ExchangeRate.from_currency, ExchangeRate.rate_date.desc())
        .all()
    )
    out: dict[str, float] = {}
    for r in rows:
        if r.from_currency not in out:  # first seen = latest due to ordering
            out[r.from_currency] = float(r.rate)
    return out
