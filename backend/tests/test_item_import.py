"""Tender item list import (CSV / Excel): preview, import, re-import.
Uses a throwaway tender and made-up item names; removes everything after."""
import io
import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.item import Item
from app.models.price import TenderItem
from app.models.tender import Tender
from app.models.user import User

client = TestClient(app)

CSV = (
    'Item Number,Item,Quantity,Specification,Bid Bond,Tender Sample\n'
    '1,_Test Import Alpha BP 2024,"1,000kg","Fine powder\nPacked in 25 kg drums","SL Rs. 450,000.00",25g\n'
    '2,_Test Import Beta USP,50 kg,,"LKR 20,000",-\n'
    ',,,,,\n'
    '3,_Test Import Gamma,2500,Crystalline,,No\n'
)


@pytest.fixture
def env():
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    t = Tender(reference=f"_TEST/{uuid.uuid4().hex[:8]}", status="active", closing_date=now_local() + timedelta(days=30))
    db.add(t)
    db.commit()
    yield {"db": db, "t": t, "h": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': staff.role})}"}}
    db.rollback()
    db.query(Tender).filter(Tender.id == t.id).delete()
    db.query(Item).filter(Item.canonical_name.like("\\_Test Import%")).delete(synchronize_session=False)
    db.commit()
    db.close()


def _post(env, action, name, data, mime="text/csv"):
    return client.post(f"/api/tenders/{env['t'].id}/items/{action}", headers=env["h"],
                       files={"file": (name, data, mime)})


def test_preview_then_import_csv(env):
    db, t = env["db"], env["t"]
    r = _post(env, "preview", "items.csv", CSV.encode())
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["columns"] == {"item_number": "Item Number", "bid_bond": "Bid Bond", "tender_sample": "Tender Sample",
                            "specification": "Specification", "quantity": "Quantity", "item": "Item"}
    assert (p["adds"], p["updates"], p["with_bid_bond"], p["with_sample"]) == (3, 0, 2, 1)  # blank line skipped
    a, b, c = p["rows"]
    assert (a["item_number"], a["quantity"], a["unit"], a["bid_bond"], a["tender_sample"]) == (1, 1000, "kg", 450000, "25g")
    assert a["specification"] == "Fine powder\nPacked in 25 kg drums"
    assert (b["quantity"], b["bid_bond"], b["tender_sample"]) == (50, 20000, None)  # "-" = no sample
    assert (c["quantity"], c["unit"], c["tender_sample"]) == (2500, "kg", None)
    assert db.query(TenderItem).filter(TenderItem.tender_id == t.id).count() == 0  # preview saves nothing

    assert _post(env, "import", "items.csv", CSV.encode()).status_code == 200
    items = {ti.item_number: ti for ti in db.query(TenderItem).filter(TenderItem.tender_id == t.id)}
    assert sorted(items) == [1, 2, 3]
    assert items[1].raw_item_name == "_Test Import Alpha BP 2024" and float(items[1].quantity) == 1000
    assert items[1].specification == "Fine powder\nPacked in 25 kg drums\nTender sample required: 25g"
    assert float(items[1].bid_security_amount) == 450000 and items[3].bid_security_amount is None
    assert all(ti.item_id for ti in items.values())  # linked to the Item Master


def test_reimport_updates_and_keeps_blank_cells(env):
    db, t = env["db"], env["t"]
    _post(env, "import", "items.csv", CSV.encode())
    items = {ti.item_number: ti for ti in db.query(TenderItem).filter(TenderItem.tender_id == t.id)}
    items[3].bid_security_amount = 7500  # typed in by hand
    db.commit()
    # A second file with only bid bonds for two items, one new item and no item number.
    again = "No.,Item,Bid Security Amount\n1,_Test Import Alpha BP 2024,\"Rs. 460,000\"\n3,_Test Import Gamma,\n,_Test Import Delta,5000\n"
    p = _post(env, "preview", "bonds.csv", again.encode()).json()
    assert (p["adds"], p["updates"]) == (1, 2) and p["rows"][2]["item_number"] == 4  # next free number
    _post(env, "import", "bonds.csv", again.encode())
    db.expire_all()
    items = {ti.item_number: ti for ti in db.query(TenderItem).filter(TenderItem.tender_id == t.id)}
    assert len(items) == 4 and float(items[1].bid_security_amount) == 460000
    assert float(items[3].bid_security_amount) == 7500  # blank cell kept the typed value
    assert float(items[1].quantity) == 1000 and "25g" in items[1].specification  # untouched columns kept


def test_excel_and_bad_files(env):
    import pandas as pd

    buf = io.BytesIO()
    pd.DataFrame({"Item Number": [1, 2], "Item": ["_Test Import Excel A", "_Test Import Excel B"],
                  "Quantity": ["100kg", "20"], "Bid Bond": [1000, None]}).to_excel(buf, index=False)
    xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    p = _post(env, "preview", "items.xlsx", buf.getvalue(), xlsx).json()
    assert [(r["item_number"], r["quantity"], r["bid_bond"]) for r in p["rows"]] == [(1, 100, 1000), (2, 20, None)]

    assert _post(env, "preview", "items.pdf", b"%PDF-1.4").status_code == 400
    r = _post(env, "preview", "x.csv", b"Code,Price\n1,2\n")
    assert r.status_code == 422 and "No item column" in r.json()["detail"]
    dup = "Item Number,Item\n1,_Test Import Dup A\n1,_Test Import Dup B\nx,_Test Import Dup C\n"
    rows = _post(env, "preview", "dup.csv", dup.encode()).json()["rows"]
    assert "appears twice" in rows[1]["warnings"][0] and "not a number" in rows[2]["warnings"][0]
