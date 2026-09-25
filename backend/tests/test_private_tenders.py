"""Private (non-SPMC) tenders: no SAQ, no default documents, no bid bonds or
SPMC history. Suppliers can't tell the tender type. Cleans up after itself."""
import uuid
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import ratelimit
from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.price import TenderItem
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.user import Notification, User

client = TestClient(app)
PDF = b"%PDF-1.4\n% test\n"


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))  # test uploads go to a temp folder
    ratelimit._hits.clear()
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    h = {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': staff.role})}"}
    tag = uuid.uuid4().hex[:8]
    email = f"private-{tag}@example.com"
    made: list = []
    yield {"db": db, "h": h, "tag": tag, "email": email, "made": made}
    db.rollback()
    db.query(Tender).filter(Tender.id.in_(made)).delete(synchronize_session=False)
    ids = [u.id for u in db.query(User).filter(User.email == email)]
    db.query(Notification).filter(Notification.user_id.in_(ids)).delete(synchronize_session=False)
    db.query(Supplier).filter(Supplier.email == email).delete(synchronize_session=False)
    db.commit()
    db.close()


def _tender(env, reference, **extra):
    r = client.post("/api/tenders", headers=env["h"], json={
        "reference": reference, "closing_date": (now_local() + timedelta(days=30)).isoformat(), **extra})
    assert r.status_code == 201, r.text
    env["made"].append(r.json()["id"])
    return r.json()


def test_type_follows_the_reference_unless_chosen(env):
    tag = env["tag"]
    assert _tender(env, f"SPMC/{tag}/2099")["tender_type"] == "spmc"
    assert _tender(env, f"HOSP-{tag}", authority="City Hospital")["tender_type"] == "private"
    t = _tender(env, f"X-{tag}", tender_type="spmc")
    assert t["tender_type"] == "spmc"
    r = client.patch(f"/api/tenders/{t['id']}", headers=env["h"], json={"tender_type": "private"})
    assert r.json()["tender_type"] == "private"


def test_private_tender_flow(env):
    db, h = env["db"], env["h"]
    t = _tender(env, f"ACME-{env['tag']}", authority="Acme Pharma (client)")
    ti = TenderItem(tender_id=t["id"], item_number=1, raw_item_name="_Test client item", quantity=100, unit="kg",
                    bid_security_amount=9999)
    db.add(ti)
    db.commit()

    # SPMC-only tools are refused.
    assert client.post(f"/api/tenders/{t['id']}/historical/parse", headers=h,
                       files={"file": ("x.xlsx", b"PK", "application/octet-stream")}).status_code == 422
    assert client.patch(f"/api/tenders/{t['id']}/bid-security/{ti.id}", headers=h,
                        json={"amount": 5}).status_code == 409
    sheet = client.get(f"/api/bids/{t['id']}", headers=h).json()
    assert sheet["tender_type"] == "private" and sheet["rows"][0]["bid_bond_lkr"] is None
    preview = client.post(f"/api/tenders/{t['id']}/items/preview", headers=h, files={"file": (
        "i.csv", b"Item Number,Item,Bid Bond\n1,_Test client item,5000\n", "text/csv")}).json()
    assert not preview["uses_bid_bonds"] and "Bid Bond" in preview["ignored_columns"]

    # Publishing adds no documents by default.
    r = client.patch(f"/api/portal-admin/tenders/{t['id']}", headers=h, json={
        "published_to_portal": True, "portal_title": "Pharmaceutical materials Q4",
        "portal_deadline": (now_local() + timedelta(days=7)).isoformat()})
    assert r.status_code == 200, r.text
    assert r.json()["requirements"] == [] and r.json()["tender_type"] == "private"

    # A supplier quotes without the "supplied USECTA before?" question.
    reg = client.post("/api/portal/auth/register", json={
        "company_name": f"_Test Private Supplier {env['tag']}", "business_type": "trader", "country": "India",
        "contact_person": "Tester", "email": env["email"], "password": "correct-horse-1"})
    s = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    body = client.get(f"/api/portal/tenders/{t['id']}", headers=s).text
    assert "Acme" not in body and "private" not in body.lower() and "ACME-" not in body  # type stays internal
    offer = client.post(f"/api/portal/items/{ti.id}/offers", headers=s).json()
    assert offer["asks_supplied_before"] is False
    client.patch(f"/api/portal/offers/{offer['id']}", headers=s, json={"unit_price": 12.5})
    for dt in ("COA", "QUOTATION"):
        client.post(f"/api/portal/offers/{offer['id']}/documents", headers=s, data={"doc_type": dt},
                    files={"file": (f"{dt}.pdf", PDF, "application/pdf")})
    r = client.post(f"/api/portal/offers/{offer['id']}/submit", headers=s)
    assert r.status_code == 200, r.text

    # Staff get bell notifications (linked to the offer) and the tab counts include it.
    mine = [n for n in client.get("/api/notifications", headers=h).json() if n["type"] == "supplier_portal"]
    new = next(n for n in mine if n["link"] == f"/supplier-portal/offers/{offer['id']}")
    assert new["title"].startswith(f"ACME-{env['tag']} · Item 1: new offer from _Test Private Supplier")
    assert any(n["title"] == f"New supplier registered: _Test Private Supplier {env['tag']}" for n in mine)
    counts = client.get(f"/api/portal-admin/summary?tender_id={t['id']}", headers=h).json()["counts"]
    assert counts == {"submitted": 1}
    client.post(f"/api/portal/offers/{offer['id']}/messages", headers=s, json={"body": "Lead time is 3 weeks."})
    msg = next(n for n in client.get("/api/notifications", headers=h).json() if "message from" in (n["title"] or "")
               and n["link"] == f"/supplier-portal/offers/{offer['id']}")
    assert msg["message"] == "Lead time is 3 weeks."

    # Accepting never asks for the SAQ; staff can't switch it on.
    r = client.post(f"/api/portal-admin/offers/{offer['id']}/decision", headers=h, json={"action": "accept"})
    assert r.json()["saq_required"] is False and r.json()["spmc"] is False and r.json()["requirements"] == []
    assert client.patch(f"/api/portal-admin/offers/{offer['id']}/saq", headers=h,
                        json={"saq_required": True}).status_code == 409

    # Documents staff add apply as listed (even an SAQ, if they want one).
    r = client.put(f"/api/portal-admin/tenders/{t['id']}/requirements", headers=h, json=[
        {"doc_type": "MSDS", "label": "Material Safety Data Sheet (MSDS)", "required": True},
        {"doc_type": "SAQ", "label": "Client questionnaire", "required": True}])
    assert r.status_code == 200
    mine = client.get(f"/api/portal/offers/{offer['id']}", headers=s).json()
    assert sorted(x["doc_type"] for x in mine["requirements"]) == ["MSDS", "SAQ"]
    assert len(mine["stage2_missing"]) == 2
