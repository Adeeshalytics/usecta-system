"""Workspace: trader quotes (typed trader names), previous tender lowest, notes.
Uses a throwaway tender and cleans up after itself."""
import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func

from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.price import HistoricalPrice, TenderItem, TraderQuote
from app.models.tender import Tender
from app.models.trader import Trader
from app.models.user import User

client = TestClient(app)


@pytest.fixture
def env():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    # An item that has prices in at least two earlier tenders.
    item_id = (
        db.query(HistoricalPrice.item_id)
        .filter(HistoricalPrice.item_id.isnot(None), HistoricalPrice.unit_price_lkr.isnot(None))
        .group_by(HistoricalPrice.item_id)
        .having(func.count(func.distinct(HistoricalPrice.tender_id)) >= 2)
        .first()[0]
    )
    tender = Tender(reference=f"_TEST/{uuid.uuid4().hex[:8]}", status="active",
                    closing_date=now_local() + timedelta(days=400))
    db.add(tender)
    db.flush()
    ti = TenderItem(tender_id=tender.id, item_id=item_id, item_number=1, raw_item_name="_Test item", unit="kg")
    db.add(ti)
    db.commit()
    trader_name = f"_Test Trader {uuid.uuid4().hex[:6]}"
    yield {"db": db, "tender": tender, "ti": ti, "item_id": item_id, "trader": trader_name,
           "h": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': staff.role})}"}}
    db.rollback()
    db.query(TraderQuote).filter(TraderQuote.tender_item_id == ti.id).delete()
    db.query(TenderItem).filter(TenderItem.id == ti.id).delete()
    db.query(Tender).filter(Tender.id == tender.id).delete()
    db.query(Trader).filter(Trader.company_name.ilike(trader_name)).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_quote_with_typed_trader_and_notes(env):
    db, h, t, ti = env["db"], env["h"], env["tender"], env["ti"]
    url = f"/api/workspace/{t.id}/quotes"
    r = client.post(url, headers=h, json={"tender_item_id": str(ti.id), "trader_name": env["trader"],
                                          "unit_price": 12.5, "currency": "USD", "notes": " CIF, 30 days "})
    assert r.status_code == 201, r.text
    first = r.json()
    assert first["trader_id"] and first["notes"] == "CIF, 30 days"
    assert "your_bid_price_lkr" not in first or first["your_bid_price_lkr"] is None  # no bid maths any more
    # Same name, other case: the same trader, not a duplicate.
    r = client.post(url, headers=h, json={"tender_item_id": str(ti.id), "trader_name": env["trader"].upper(),
                                          "unit_price": 11.0, "currency": "USD"})
    assert r.json()["trader_id"] == first["trader_id"]
    assert db.query(Trader).filter(Trader.company_name.ilike(env["trader"])).count() == 1

    item = client.get(f"/api/workspace/{t.id}/comparison", headers=h).json()["items"][0]
    assert [q["trader_name"] for q in item["quotes"]] == [env["trader"], env["trader"]]
    assert item["quotes"][0]["notes"] == "CIF, 30 days"
    assert "selected_bid_price_lkr" not in item and "your_bid_price_lkr" not in item["quotes"][0]


def test_previous_tender_lowest_and_item_notes(env):
    db, h, t, ti = env["db"], env["h"], env["tender"], env["ti"]
    item = client.get(f"/api/workspace/{t.id}/comparison", headers=h).json()["items"][0]
    prev = item["previous_tender_lowest"]
    # Expected: the lowest price in the latest earlier tender that priced this item.
    rows = (
        db.query(HistoricalPrice, Tender)
        .join(Tender, Tender.id == HistoricalPrice.tender_id)
        .filter(HistoricalPrice.item_id == env["item_id"], HistoricalPrice.unit_price_lkr.isnot(None))
        .all()
    )
    latest = max(rows, key=lambda r: (r[1].closing_date, r[1].reference))[1]
    lowest = min(float(hp.unit_price_lkr) for hp, tt in rows if tt.id == latest.id)
    assert prev["tender_reference"] == latest.reference and prev["price_lkr"] == lowest
    assert item["historical_lowest"] <= prev["price_lkr"]

    r = client.patch(f"/api/tenders/{t.id}/items/{ti.id}/notes", headers=h, json={"notes": "  Ask for GMP  "})
    assert r.status_code == 200 and r.json()["notes"] == "Ask for GMP"
    item = client.get(f"/api/workspace/{t.id}/comparison", headers=h).json()["items"][0]
    assert item["notes"] == "Ask for GMP"
    assert client.patch(f"/api/tenders/{t.id}/items/{ti.id}/notes", headers=h, json={"notes": ""}).json()["notes"] is None
