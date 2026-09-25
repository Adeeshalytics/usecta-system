"""Exchange rates fetched from the internet (sources mocked; no network) and
entered by hand. Uses the ISO test currency XTS so real rates are untouched."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core.security import create_access_token
from app.database import SessionLocal
from app.main import app
from app.models.price import ExchangeRate
from app.models.user import User
from app.services import fx

client = TestClient(app)
DAY = date(2031, 1, 15)


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setattr(settings, "FX_CURRENCIES", ["XTS"])
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    yield db, {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': staff.role})}"}
    db.query(ExchangeRate).filter(ExchangeRate.from_currency == "XTS").delete()
    db.commit()
    db.close()


def _sources(monkeypatch, *results):
    """Replace the public sources; each result is a rate or an exception."""
    def make(r):
        def fn():
            if isinstance(r, Exception):
                raise r
            return DAY, {"XTS": r, "USD": 330.0}
        return fn
    monkeypatch.setattr(fx, "SOURCES", tuple((f"source{i}", make(r)) for i, r in enumerate(results)))


def _xts(db):
    db.expire_all()
    return db.query(ExchangeRate).filter(ExchangeRate.from_currency == "XTS").all()


def test_refresh_adds_one_rate_per_day(env, monkeypatch):
    db, staff = env
    _sources(monkeypatch, 123.45)
    r = client.post("/api/exchange-rates/refresh", headers=staff)
    assert r.status_code == 200, r.text
    assert r.json() == {"source": "source0", "rate_date": "2031-01-15", "added": 1}
    assert client.post("/api/exchange-rates/refresh", headers=staff).json()["added"] == 0  # already there
    rows = _xts(db)
    assert len(rows) == 1 and float(rows[0].rate) == 123.45 and rows[0].source == "source0"


def test_falls_back_to_the_next_source(env, monkeypatch):
    db, staff = env
    _sources(monkeypatch, OSError("offline"), 99.5)
    assert client.post("/api/exchange-rates/refresh", headers=staff).json()["source"] == "source1"
    _sources(monkeypatch, OSError("offline"), ValueError("bad data"))
    r = client.post("/api/exchange-rates/refresh", headers=staff)
    assert r.status_code == 502 and "offline" in r.json()["detail"]


def test_hand_entered_rate_wins(env, monkeypatch):
    db, staff = env
    _sources(monkeypatch, 100.0)
    client.post("/api/exchange-rates/refresh", headers=staff)
    manual = {"from_currency": "xts", "rate": 101.25, "rate_date": DAY.isoformat()}
    assert client.post("/api/exchange-rates", headers=staff, json=manual).status_code == 201
    client.post("/api/exchange-rates/refresh", headers=staff)  # must not overwrite it
    rows = _xts(db)
    assert len(rows) == 1 and float(rows[0].rate) == 101.25 and rows[0].source == "manual"
    latest = {r["from_currency"]: r for r in client.get("/api/exchange-rates/latest", headers=staff).json()}
    assert float(latest["XTS"]["rate"]) == 101.25


def test_refresh_is_staff_only(env):
    assert client.post("/api/exchange-rates/refresh").status_code == 401
