"""Dashboard price chart: single-tender items are listed, items are A–Z, and each
point carries every recorded price (lowest first) for the hover card."""
import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.item import Item
from app.models.price import HistoricalPrice
from app.models.tender import Tender
from app.models.user import User

client = TestClient(app)


@pytest.fixture
def env():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    tag = uuid.uuid4().hex[:8]
    # Named so that "B" sorts before "Z" although "Z" was created first.
    two = Item(canonical_name=f"_Test trend Z {tag}")
    one = Item(canonical_name=f"_Test trend B {tag}")
    # Keep the year numeric so the production reference parser orders 01 before 02.
    t1 = Tender(reference=f"_TEST/01/2026-{tag}", status="closed", closing_date=now_local() - timedelta(days=200))
    t2 = Tender(reference=f"_TEST/02/2026-{tag}", status="closed", closing_date=now_local() - timedelta(days=50))
    db.add_all([two, one, t1, t2])
    db.flush()
    rows = (
        (t1, two, 10.0, "USD", 10.0, 3050), (t1, two, 12.5, "USD", 12.5, 3812.5),
        (t2, two, 9.0, "USD", 9.0, 2970),
        # One tender only; the LKR quote keeps its original price for the card.
        (t2, one, 990, "LKR", 3.0, 990), (t2, one, 4.0, "USD", 4.0, 1320),
    )
    for t, item, price, cur, usd, lkr in rows:
        db.add(HistoricalPrice(tender_id=t.id, item_id=item.id, unit_price=price, currency=cur,
                               unit_price_usd=usd, unit_price_lkr=lkr, local_agent_raw=f"Agent {price}"))
    db.commit()
    ids = dict(items=[two.id, one.id], tenders=[t1.id, t2.id])
    yield {"tag": tag, **ids, "h": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': 'admin'})}"}}
    db.rollback()
    db.query(Tender).filter(Tender.id.in_(ids["tenders"])).delete(synchronize_session=False)
    db.query(Item).filter(Item.id.in_(ids["items"])).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_price_trends(env):
    items = client.get("/api/analytics/price-trends", headers=env["h"]).json()["items"]
    names = [i["item_name"] for i in items]
    assert names == sorted(names, key=str.casefold)

    mine = [i for i in items if env["tag"] in i["item_name"]]
    assert [i["item_name"].split()[2] for i in mine] == ["B", "Z"]
    single, double = mine

    # Priced in one tender: listed, with no change %.
    assert len(single["points"]) == 1 and single["change_pct"] is None
    p = single["points"][0]
    assert p["lowest_usd"] == 3.0
    assert [(x["price"], x["currency"], x["price_usd"]) for x in p["prices"]] == [(990, "LKR", 3.0), (4.0, "USD", 4.0)]

    # Two tenders: every price per tender, lowest first; change on the lowest.
    first, last = double["points"]
    assert [x["price_usd"] for x in first["prices"]] == [10.0, 12.5]
    assert first["prices"][0]["local_agent"] == "Agent 10.0"
    assert first["prices"][0]["display_name"] == "Agent 10.0"
    assert (first["lowest_usd"], last["lowest_usd"]) == (10.0, 9.0)
    assert double["change_pct"] == -10.0

    # Asking for at least two tenders still leaves single-tender items out.
    two_plus = client.get("/api/analytics/price-trends?min_tenders=2", headers=env["h"]).json()["items"]
    assert str(env["items"][1]) not in {i["item_id"] for i in two_plus}


def test_price_trends_fallback():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    tag = uuid.uuid4().hex[:8]
    item = Item(canonical_name=f"_Test fallback {tag}")
    tender = Tender(reference=f"_TEST/FB/{tag}", status="closed", closing_date=now_local())
    db.add_all([item, tender])
    db.flush()
    # 1. All present -> manufacturer
    hp1 = HistoricalPrice(tender_id=tender.id, item_id=item.id, unit_price=10.0, currency="USD",
                          unit_price_usd=10.0, local_agent_raw="Agent A", manufacturer_raw="Mfr A", trader_raw="Trader A")
    # 2. Manufacturer blank -> supplier, even when the local agent is present
    hp2 = HistoricalPrice(tender_id=tender.id, item_id=item.id, unit_price=20.0, currency="USD",
                          unit_price_usd=20.0, local_agent_raw="Agent B", manufacturer_raw="  ", trader_raw="Trader B")
    # 3. Manufacturer & supplier blank -> local agent
    hp3 = HistoricalPrice(tender_id=tender.id, item_id=item.id, unit_price=30.0, currency="USD",
                          unit_price_usd=30.0, local_agent_raw="Agent C", manufacturer_raw="", trader_raw="  ")
    # 4. None present -> None
    hp4 = HistoricalPrice(tender_id=tender.id, item_id=item.id, unit_price=40.0, currency="USD",
                          unit_price_usd=40.0)
    db.add_all([hp1, hp2, hp3, hp4])
    db.commit()
    token = create_access_token(str(staff.id), {"role": "admin"})
    try:
        items = client.get("/api/analytics/price-trends", headers={"Authorization": f"Bearer {token}"}).json()["items"]
        trend = next(i for i in items if i["item_id"] == str(item.id))
        prices = trend["points"][0]["prices"]
        assert prices[0]["display_name"] == "Mfr A"
        assert prices[1]["display_name"] == "Trader B"
        assert prices[2]["display_name"] == "Agent C"
        assert prices[3]["display_name"] is None
    finally:
        db.rollback()
        db.query(HistoricalPrice).filter(HistoricalPrice.tender_id == tender.id).delete(synchronize_session=False)
        db.query(Tender).filter(Tender.id == tender.id).delete(synchronize_session=False)
        db.query(Item).filter(Item.id == item.id).delete(synchronize_session=False)
        db.commit()
        db.close()

