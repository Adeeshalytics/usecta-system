"""Exchange rates to LKR from free public sources (no API key).

Rates are market mid-rates, fetched once a week in the background and on demand
from Settings. A rate someone entered by hand for a date is never overwritten.
"""
import json
import logging
import urllib.request
import uuid
from datetime import date, datetime, timezone

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import settings
from app.models.price import ExchangeRate

log = logging.getLogger(__name__)

_UA = {"User-Agent": "usecta-procurement/1.0"}


def _get_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=_UA)
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)


def _open_er_api() -> tuple[date, dict[str, float]]:
    d = _get_json("https://open.er-api.com/v6/latest/LKR")
    if d.get("result") != "success":
        raise ValueError(f"open.er-api.com: {d.get('error-type', 'error')}")
    day = datetime.fromtimestamp(d["time_last_update_unix"], tz=timezone.utc).date()
    return day, {k: 1 / v for k, v in d["rates"].items() if v}


def _currency_api() -> tuple[date, dict[str, float]]:
    d = _get_json("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/lkr.json")
    return date.fromisoformat(d["date"]), {k.upper(): 1 / v for k, v in d["lkr"].items() if v}


# (name shown in Settings, fetcher returning (rate date, LKR per 1 unit of each currency))
SOURCES = (
    ("ExchangeRate-API (open.er-api.com)", _open_er_api),
    ("fawazahmed0 currency-api", _currency_api),
)


def fetch() -> tuple[str, date, dict[str, float]]:
    """(source, rate date, LKR per unit) from the first source that answers."""
    errors = []
    for name, fn in SOURCES:
        try:
            day, rates = fn()
            return name, day, rates
        except Exception as exc:  # network, parsing: try the next source
            errors.append(f"{name}: {exc}")
    raise RuntimeError("Could not fetch exchange rates. " + "; ".join(errors))


def update_rates(db: Session, currencies: list[str] | None = None) -> tuple[str, date, int]:
    """Store today's fetched rates. Existing rates for that date (hand-entered or
    already fetched) are kept. Returns (source, rate date, rows added)."""
    source, day, rates = fetch()
    added = 0
    for cur in currencies or settings.FX_CURRENCIES:
        if cur not in rates:
            continue
        res = db.execute(
            insert(ExchangeRate.__table__)
            .values(id=uuid.uuid4(), from_currency=cur, to_currency="LKR",
                    rate=round(rates[cur], 6), rate_date=day, source=source)
            .on_conflict_do_nothing(index_elements=["from_currency", "to_currency", "rate_date"])
        )
        added += res.rowcount
    db.commit()
    return source, day, added


def has_rate_for(db: Session, day: date, currency: str = "USD") -> bool:
    return (
        db.query(ExchangeRate.id)
        .filter(ExchangeRate.from_currency == currency, ExchangeRate.to_currency == "LKR",
                ExchangeRate.rate_date >= day)
        .first()
        is not None
    )
