"""My Bids: supplier price choice, mark-up, comparison with the previous tender
lowest, commission and bid bond totals. Throwaway data, removed afterwards."""
import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.item import Item
from app.models.portal import SupplierOffer
from app.models.price import HistoricalPrice, TenderItem, TraderQuote
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.user import User
from app.services import bids as svc

client = TestClient(app)


@pytest.fixture
def env():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    tag = uuid.uuid4().hex[:8]
    item = Item(canonical_name=f"_Test bid item {tag}")
    earlier = Tender(reference=f"_TEST/A{tag}", status="closed", closing_date=now_local() + timedelta(days=300))
    older = Tender(reference=f"_TEST/0{tag}", status="closed", closing_date=now_local() + timedelta(days=200))
    tender = Tender(reference=f"_TEST/B{tag}", status="active", closing_date=now_local() + timedelta(days=400))
    supplier = Supplier(name=f"_Test Bid Supplier {tag}", email=f"bids-{tag}@example.com")
    db.add_all([item, earlier, older, tender, supplier])
    db.flush()
    # The most recent earlier tender's lowest is USD 42 (an older tender had 30).
    for t, price in ((earlier, 42.0), (earlier, 47.5), (older, 30.0)):
        db.add(HistoricalPrice(tender_id=t.id, item_id=item.id, unit_price=price, currency="USD",
                               unit_price_lkr=price * 300, unit_price_usd=price))
    ti = TenderItem(tender_id=tender.id, item_id=item.id, item_number=1, raw_item_name="_Test bid item BP",
                    quantity=2500, unit="kg", bid_security_amount=150000)
    ti2 = TenderItem(tender_id=tender.id, item_number=2, raw_item_name="_Test other item", quantity=10,
                     unit="kg", bid_security_amount=5000)
    db.add_all([ti, ti2])
    db.commit()
    yield {"db": db, "t": tender, "ti": ti, "ti2": ti2, "supplier": supplier,
           "h": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': staff.role})}"}}
    db.rollback()
    db.query(Tender).filter(Tender.id.in_([tender.id, earlier.id, older.id])).delete(synchronize_session=False)
    db.query(Item).filter(Item.id == item.id).delete()
    db.query(Supplier).filter(Supplier.id == supplier.id).delete()
    db.commit()
    db.close()


def _row(sheet, ti):
    return next(r for r in sheet["rows"] if r["tender_item_id"] == str(ti.id))


def test_max_margin_to_beat():
    assert svc.max_margin_to_beat(40.0, 42.0) == 4.9  # 5.0% would tie at 42.00
    assert svc.max_margin_to_beat(40.0, 44.0) == 9.9
    assert svc.max_margin_to_beat(45.0, 42.0) < 0  # supplier already above the previous lowest


def test_manual_price_markup_and_totals(env):
    h, t, ti, ti2 = env["h"], env["t"], env["ti"], env["ti2"]
    url = f"/api/bids/{t.id}"
    sheet = client.get(url, headers=h).json()
    row = _row(sheet, ti)
    assert row["source"] is None and row["bid_price"] is None
    assert row["previous_lowest"]["price"] == 42.0 and row["previous_lowest"]["tender_reference"].startswith("_TEST/A")

    client.patch(url, headers=h, json={"default_margin_pct": 8})
    r = client.patch(f"{url}/items/{ti.id}", headers=h,
                     json={"source": "manual", "supplier_price": 40, "supplier_name": "Acme"})
    assert r.status_code == 200, r.text
    row = _row(r.json(), ti)
    usd = svc.latest_rates(env["db"])["USD"][0]
    assert row["source"] == "manual" and row["supplier_name"] == "Acme" and row["margin_is_default"]
    assert row["bid_price"] == 43.2 and row["commission_per_unit"] == 3.2
    assert row["commission_lkr"] == round(3.2 * 2500 * usd, 2)
    assert row["diff_vs_previous_pct"] == 2.86 and row["status"] == "amber" and row["max_margin_to_beat"] == 4.9

    # Per-item margin, then back to the default.
    row = _row(client.patch(f"{url}/items/{ti.id}", headers=h, json={"margin_pct": 4.9}).json(), ti)
    assert row["bid_price"] == 41.96 and row["status"] == "green" and not row["margin_is_default"]
    sheet = client.patch(url, headers=h, json={"apply_to_all": True}).json()
    assert _row(sheet, ti)["bid_price"] == 43.2

    # Totals count only the items being bid on; "bid on all priced items" ticks priced ones only.
    assert sheet["totals"]["bidding"] == 0 and sheet["totals"]["commission_lkr"] == 0
    sheet = client.patch(url, headers=h, json={"bid_on_priced": True}).json()
    assert _row(sheet, ti)["bidding"] and not _row(sheet, ti2)["bidding"]
    assert sheet["totals"]["bid_bond_lkr"] == 150000 and sheet["totals"]["commission_lkr"] == _row(sheet, ti)["commission_lkr"]
    sheet = client.patch(f"{url}/items/{ti2.id}", headers=h, json={"bidding": True}).json()
    assert sheet["totals"]["bid_bond_lkr"] == 155000 and sheet["totals"]["bidding"] == 2
    # The same tick as the tender's Bid Bonds card.
    bonds = client.get(f"/api/tenders/{t.id}/bid-security", headers=h).json()
    assert bonds["selected_total"] == 155000


def test_supplier_price_is_picked_automatically(env):
    db, h, t, ti = env["db"], env["h"], env["t"], env["ti"]
    url = f"/api/bids/{t.id}"
    client.patch(url, headers=h, json={"default_margin_pct": 10})
    q = TraderQuote(tender_item_id=ti.id, unit_price=50, currency="USD", selected=True)
    draft = SupplierOffer(tender_item_id=ti.id, supplier_id=env["supplier"].id, status="draft", unit_price=20, currency="USD")
    db.add_all([q, draft])
    db.commit()
    row = _row(client.get(url, headers=h).json(), ti)
    assert row["source"] == "workspace" and row["auto"] and row["supplier_price"] == 50  # drafts don't count

    # An accepted portal offer takes over; the lowest accepted one wins.
    for price in (46.0, 45.0):
        db.add(SupplierOffer(tender_item_id=ti.id, supplier_id=env["supplier"].id, status="accepted",
                             unit_price=price, currency="USD"))
    db.commit()
    row = _row(client.get(url, headers=h).json(), ti)
    assert row["source"] == "portal" and row["supplier_price"] == 45.0 and row["bid_price"] == 49.5
    assert {o["kind"] for o in row["options"]} == {"portal", "workspace"} and len(row["options"]) == 3

    # Pick another option explicitly, then go back to automatic.
    r = client.patch(f"{url}/items/{ti.id}", headers=h, json={"source": "workspace", "trader_quote_id": str(q.id)})
    row = _row(r.json(), ti)
    assert row["source"] == "workspace" and not row["auto"] and row["supplier_price"] == 50
    r = client.patch(f"{url}/items/{ti.id}", headers=h, json={"source": "portal", "supplier_offer_id": str(draft.id)})
    assert r.status_code == 422  # only accepted offers
    row = _row(client.patch(f"{url}/items/{ti.id}", headers=h, json={"source": "auto"}).json(), ti)
    assert row["auto"] and row["supplier_price"] == 45.0

    assert client.get("/api/bids", headers=h).status_code == 200
    assert any(x["reference"] == t.reference for x in client.get("/api/bids", headers=h).json())
