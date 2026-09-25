"""Recorded prices keep their quoted USD. A newer exchange rate must never change
the USD shown for a past bid (it only affects today's conversions)."""
import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.item import Item
from app.models.price import ExchangeRate, HistoricalPrice, TenderItem
from app.models.tender import Tender
from app.models.user import User
from app.services.analytics_refresh import refresh_item_price_stats

client = TestClient(app)


@pytest.fixture
def env():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    tag = uuid.uuid4().hex[:8]
    item = Item(canonical_name=f"_Test usd item {tag}")
    old1 = Tender(reference=f"_TEST/U1/{tag}", status="closed", closing_date=now_local() - timedelta(days=300))
    old2 = Tender(reference=f"_TEST/U2/{tag}", status="closed", closing_date=now_local() - timedelta(days=100))
    new = Tender(reference=f"_TEST/U3/{tag}", status="active", closing_date=now_local() + timedelta(days=30))
    db.add_all([item, old1, old2, new])
    db.flush()
    # old1 recorded at 305 LKR/USD (like the real SPMC imports), old2 later at 330.
    for t, price, rate in ((old1, 85.26, 305), (old1, 90.10, 305), (old2, 87.65, 330), (old2, 84.90, 330)):
        db.add(HistoricalPrice(tender_id=t.id, item_id=item.id, unit_price=price, currency="USD",
                               unit_price_lkr=round(price * rate, 4), exchange_rate_used=rate, unit_price_usd=price))
    db.add(TenderItem(tender_id=new.id, item_id=item.id, item_number=1, raw_item_name="_Test usd item"))
    # A much newer USD rate arrives (as the weekly update does).
    rate = ExchangeRate(from_currency="USD", to_currency="LKR", rate=400, rate_date=date(2099, 1, 1), source="_test")
    db.add(rate)
    db.commit()
    refresh_item_price_stats(db)
    ids = dict(item=item.id, tenders=[old1.id, old2.id, new.id], rate=rate.id, new=new.id)
    yield {"db": db, **ids, "h": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': 'admin'})}"}}
    db.rollback()
    db.query(ExchangeRate).filter(ExchangeRate.id == ids["rate"]).delete()
    db.query(Tender).filter(Tender.id.in_(ids["tenders"])).delete(synchronize_session=False)
    db.query(Item).filter(Item.id == ids["item"]).delete()
    db.commit()
    refresh_item_price_stats(db)
    db.close()


def test_quoted_usd_survives_a_new_rate(env):
    h = env["h"]
    hist = client.get(f"/api/items/{env['item']}/price-history", headers=h).json()
    # Sorted by USD, shown as quoted (not LKR / 400).
    assert [r["unit_price_usd"] for r in hist] == [84.90, 85.26, 87.65, 90.10]

    ws = client.get(f"/api/workspace/{env['new']}/comparison", headers=h).json()["items"][0]
    # Lowest is ranked in USD: $84.90 (28,017 LKR at 330) beats $85.26 (26,004 LKR at 305).
    assert ws["historical_lowest_usd"] == 84.90 and ws["historical_highest_usd"] == 90.10
    assert ws["historical_average_usd"] == round((85.26 + 90.10 + 87.65 + 84.90) / 4, 4)
    assert ws["lowest_price_detail"]["price_original"] == 84.90
    assert ws["previous_tender_lowest"]["price_usd"] == 84.90

    trend = next(i for i in client.get("/api/analytics/price-trends", headers=h).json()["items"]
                 if i["item_id"] == str(env["item"]))
    pts = {p["tender"].split("/")[1]: p for p in trend["points"]}  # U1 / U2
    assert (pts["U1"]["lowest_usd"], pts["U2"]["lowest_usd"]) == (85.26, 84.90)
    # LKR stays as recorded, for reference.
    assert (pts["U1"]["lowest_lkr"], pts["U2"]["lowest_lkr"]) == (round(85.26 * 305, 2), round(84.90 * 330, 2))

    sheet = client.get(f"/api/bids/{env['new']}", headers=h).json()
    assert sheet["rows"][0]["previous_lowest"]["price"] == 84.90


def test_quotes_are_compared_in_usd(env):
    """A quote equal to the lowest in USD is green, whatever today's LKR rate."""
    h = env["h"]
    ws = client.get(f"/api/workspace/{env['new']}/comparison", headers=h).json()["items"][0]
    r = client.post(f"/api/workspace/{env['new']}/quotes", headers=h,
                    json={"tender_item_id": ws["tender_item_id"], "unit_price": 84.90, "currency": "USD"})
    assert r.status_code == 201, r.text
    q = client.get(f"/api/workspace/{env['new']}/comparison", headers=h).json()["items"][0]["quotes"][0]
    assert q["unit_price_usd"] == 84.90 and q["status"] == "green" and q["diff_pct"] == 0
    r = client.post(f"/api/workspace/{env['new']}/quotes", headers=h,
                    json={"tender_item_id": ws["tender_item_id"], "unit_price": 93.39, "currency": "USD"})
    q = client.get(f"/api/workspace/{env['new']}/comparison", headers=h).json()["items"][0]["quotes"][1]
    assert q["status"] == "amber" and q["diff_pct"] == 10.0  # 10% above in USD
