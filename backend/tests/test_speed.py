"""Speed: the My Bids list does the same number of database look-ups however many
tenders there are, and the server starts without loading the spreadsheet code
(it has 1 GB of memory, and every worker would carry it)."""
import subprocess
import sys
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event

from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal, engine
from app.main import app
from app.models.bid import ItemBid
from app.models.portal import SupplierOffer
from app.models.price import TenderItem, TraderQuote
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.trader import Trader
from app.models.user import User

client = TestClient(app)


@pytest.fixture
def env():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    tag = uuid.uuid4().hex[:8]
    supplier = Supplier(name=f"_Test Speed Supplier {tag}", email=f"speed-{tag}@example.com")
    trader = Trader(company_name=f"_Test Speed Trader {tag}")
    db.add_all([supplier, trader])
    db.flush()
    made = []

    def add_tender(n: int, kind: str = "spmc") -> Tender:
        """One item priced from each source: portal offer, workspace quote, typed, none."""
        t = Tender(reference=f"_TEST/{n}{tag}", status="active", tender_type=kind, default_margin_pct=5 + n,
                   closing_date=now_local() + timedelta(days=400 + n))
        db.add(t)
        db.flush()
        rows = [TenderItem(tender_id=t.id, item_number=i, raw_item_name=f"_Test speed {i}", quantity=100 * i, unit="kg",
                           bid_security_amount=1000 * i, bid_bond_selected=i != 2) for i in (1, 2, 3, 4)]
        db.add_all(rows)
        db.flush()
        db.add_all([
            SupplierOffer(supplier_id=supplier.id, tender_item_id=rows[0].id, status="accepted",
                          unit_price=40 + n, currency="USD"),
            TraderQuote(tender_item_id=rows[1].id, trader_id=trader.id, unit_price=30 + n, currency="USD", selected=True),
            TraderQuote(tender_item_id=rows[1].id, trader_id=trader.id, unit_price=20 + n, currency="USD"),
            ItemBid(tender_item_id=rows[2].id, source="manual", supplier_price=10 + n, currency="XXX", margin_pct=12),
        ])
        db.commit()
        made.append(t.id)
        return t

    yield {"add": add_tender, "h": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': 'admin'})}"}}
    db.rollback()
    db.query(SupplierOffer).filter(SupplierOffer.supplier_id == supplier.id).delete(synchronize_session=False)
    db.query(Tender).filter(Tender.id.in_(made)).delete(synchronize_session=False)
    db.query(Supplier).filter(Supplier.id == supplier.id).delete()
    db.query(Trader).filter(Trader.id == trader.id).delete()
    db.commit()
    db.close()


def _get(path, headers):
    """The answer, and how many database look-ups it took."""
    seen = []

    def count(*args):
        seen.append(args[2])

    event.listen(engine, "before_cursor_execute", count)
    try:
        r = client.get(path, headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert r.status_code == 200, r.text
    return r.json(), len(seen)


def test_bids_list_work_does_not_grow_with_tenders(env):
    env["add"](1)
    _, one = _get("/api/bids", env["h"])
    env["add"](2)
    env["add"](3, "private")
    _, three = _get("/api/bids", env["h"])
    assert three == one <= 10


def test_bids_list_matches_each_sheet(env):
    mine = {str(env["add"](n, kind).id) for n, kind in ((1, "spmc"), (2, "private"))}
    rows = {r["tender_id"]: r for r in _get("/api/bids", env["h"])[0]}
    assert mine <= rows.keys()
    for tender_id, row in rows.items():
        sheet, _ = _get(f"/api/bids/{tender_id}", env["h"])
        assert row == {k: v for k, v in sheet.items() if k not in ("rates", "rows")}
    totals = next(rows[i]["totals"] for i in mine if rows[i]["tender_type"] == "spmc")
    assert (totals["items"], totals["priced"], totals["bidding"], totals["missing_rates"]) == (4, 3, 3, ["XXX"])


def test_server_starts_without_the_spreadsheet_code():
    code = "import sys, app.main; print([m for m in ('openpyxl', 'numpy', 'pandas', 'PIL') if m in sys.modules])"
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True,
                         cwd=Path(__file__).resolve().parents[1], timeout=60)
    assert out.stdout.strip() == "[]", out.stdout + out.stderr[-500:]
