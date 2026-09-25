"""USD values of stored prices.

A price quoted in USD is always shown as that USD amount. It is NEVER
recomputed from its LKR value with a newer exchange rate: LKR values are kept
for LKR totals, converted at the rate in force when the price was recorded.
Prices quoted in another currency (EUR, LKR) get a USD equivalent at the USD
rate their tender was recorded with, not today's.
"""
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.price import ExchangeRate, HistoricalPrice
from app.models.tender import Tender


def usd(price, currency: str | None, price_lkr, usd_rate: float | None) -> float | None:
    """The USD amount: the price itself when quoted in USD, else LKR / usd_rate."""
    if price is not None and (currency or "").upper() == "USD":
        return float(price)
    if price_lkr is not None and usd_rate:
        return round(float(price_lkr) / usd_rate, 4)
    return None


def tender_usd_rates(db: Session, tender_ids) -> dict:
    """tender id -> the USD->LKR rate its prices were recorded with."""
    tender_ids = {t for t in tender_ids if t}
    if not tender_ids:
        return {}
    out = {
        tid: float(rate)
        for tid, rate in db.query(HistoricalPrice.tender_id, func.max(HistoricalPrice.exchange_rate_used))
        .filter(HistoricalPrice.tender_id.in_(tender_ids), HistoricalPrice.currency == "USD",
                HistoricalPrice.exchange_rate_used.isnot(None))
        .group_by(HistoricalPrice.tender_id)
        if rate
    }
    # No USD bids in the tender: the USD rate on file at its closing date (else the oldest).
    usd_rates = db.query(ExchangeRate).filter(ExchangeRate.from_currency == "USD",
                                              ExchangeRate.to_currency == "LKR").order_by(ExchangeRate.rate_date).all()
    if usd_rates:
        for t in db.query(Tender).filter(Tender.id.in_(tender_ids - set(out))):
            day = t.closing_date.date() if t.closing_date else None
            earlier = [r for r in usd_rates if day and r.rate_date <= day]
            out[t.id] = float((earlier[-1] if earlier else usd_rates[0]).rate)
    return out


def usd_now(db: Session, price, currency: str | None, price_lkr) -> float | None:
    """USD of a price being recorded or quoted now: the price itself when in USD
    (the normal case), else its LKR value at today's USD rate."""
    return usd(price, currency, price_lkr, current_usd_rate(db))


def current_usd_rate(db: Session) -> float | None:
    """Today's USD->LKR rate, for current prices (offers, quotes) only."""
    r = (
        db.query(ExchangeRate)
        .filter(ExchangeRate.from_currency == "USD", ExchangeRate.to_currency == "LKR")
        .order_by(ExchangeRate.rate_date.desc())
        .first()
    )
    return float(r.rate) if r else None
