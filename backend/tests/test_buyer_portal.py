"""Buyer portal end to end: sign-up, post a request, USECTA quotes and sends
documents, buyer accepts. Buyers only ever see their own requests, and USECTA's
prices/documents only once sent. Cleans up after itself."""
import io
import uuid
import zipfile

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import ratelimit
from app.core.security import create_access_token
from app.database import SessionLocal
from app.main import app
from app.models.buyer import Buyer, BuyerRequest
from app.models.portal import SupplierOffer
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.user import Notification, User

client = TestClient(app)
PDF = b"%PDF-1.4\n% test\n"


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    ratelimit._hits.clear()
    db = SessionLocal()
    staff = db.query(User).filter(User.role == "admin").first()
    tag = uuid.uuid4().hex[:8]
    emails = [f"buyer-{tag}-{i}@example.com" for i in range(2)]
    tokens = []
    for i, email in enumerate(emails):
        r = client.post("/api/buyer/auth/register", json={
            "company_name": f"_Test Buyer {i} {tag}", "contact_person": f"Buyer {i}", "email": email,
            "password": "correct-horse-1"})
        assert r.status_code == 201, r.text
        tokens.append({"Authorization": f"Bearer {r.json()['access_token']}"})
    yield {"db": db, "a": tokens[0], "b": tokens[1], "emails": emails, "tag": tag,
           "staff": {"Authorization": f"Bearer {create_access_token(str(staff.id), {'role': staff.role})}"}}
    db.rollback()
    buyer_ids = [b.id for b in db.query(Buyer).filter(Buyer.email.in_(emails))]
    tender_ids = [r.tender_id for r in db.query(BuyerRequest).filter(BuyerRequest.buyer_id.in_(buyer_ids),
                                                                     BuyerRequest.tender_id.isnot(None))]
    user_ids = [u.id for u in db.query(User).filter(User.buyer_id.in_(buyer_ids))]
    db.query(Notification).filter(Notification.user_id.in_(user_ids)).delete(synchronize_session=False)
    db.query(Buyer).filter(Buyer.email.in_(emails)).delete(synchronize_session=False)  # cascades
    db.query(Tender).filter(Tender.id.in_(tender_ids)).delete(synchronize_session=False)
    db.query(Supplier).filter(Supplier.name.like(f"%{tag}%")).delete(synchronize_session=False)
    db.query(Notification).filter(Notification.type == "buyer_request",
                                  Notification.title.ilike(f"%{tag}%")).delete(synchronize_session=False)
    db.commit()
    db.close()


REQUEST = {
    "items": [
        {"item_name": "Atorvastatin Calcium IP 2022", "quantity": 500, "unit": "kg", "target_price": 80,
         "specification": "Very fine powder"},
        {"item_name": "Some Excipient", "quantity": 20, "unit": "kg"},
    ],
    "payment_terms": "LC_SIGHT",
    "documents_required": ["COA", "MSDS", "OTHER"],
    "documents_other": "Stability data",
    "notes": "Delivery to Colombo",
}


def test_register_and_sign_in(env):
    dup = client.post("/api/buyer/auth/register", json={
        "company_name": "Dup", "contact_person": "Dup", "email": env["emails"][0].upper(), "password": "x" * 10})
    assert dup.status_code == 400
    r = client.post("/api/auth/login", data={"username": env["emails"][0], "password": "correct-horse-1"})
    assert r.status_code == 200
    me = client.get("/api/buyer/me", headers=env["a"]).json()
    assert me["buyer"]["name"].startswith("_Test Buyer 0")
    # A buyer can't reach the staff app or the supplier portal.
    assert client.get("/api/tenders", headers=env["a"]).status_code == 403
    assert client.get("/api/portal/tenders", headers=env["a"]).status_code == 403


def test_request_quote_and_accept(env):
    a, b, staff = env["a"], env["b"], env["staff"]
    assert client.post("/api/buyer/requests", headers=a, json={**REQUEST, "items": []}).status_code == 422
    assert client.post("/api/buyer/requests", headers=a,
                       json={**REQUEST, "documents_required": ["NOPE"]}).status_code == 422
    r = client.post("/api/buyer/requests", headers=a, json=REQUEST)
    assert r.status_code == 201, r.text
    req = r.json()
    rid, ref = req["id"], req["reference"]
    assert ref.startswith("R-") and req["status"] == "new" and req["item_count"] == 2
    assert req["payment_terms_label"] == "L/C at sight" and req["documents_other"] == "Stability data"
    item1 = req["items"][0]["id"]

    # The buyer attaches a specification to item 1.
    r = client.post(f"/api/buyer/requests/{rid}/files", headers=a, data={"request_item_id": item1},
                    files={"file": ("spec.pdf", PDF, "application/pdf")})
    assert r.status_code == 201 and r.json()["spec_files"][0]["request_item_id"] == item1

    # Other buyers can't see it; staff can, with an SPMC price reference.
    assert client.get(f"/api/buyer/requests/{rid}", headers=b).status_code == 404
    assert client.get("/api/buyer/requests", headers=b).json() == []
    rows = client.get("/api/buyer-admin/requests?status=new", headers=staff).json()
    assert any(x["id"] == rid and x["buyer_name"].startswith("_Test Buyer 0") for x in rows)
    d = client.get(f"/api/buyer-admin/requests/{rid}", headers=staff).json()
    ref1 = d["items"][0]["reference"]
    assert ref1["matched_item"] and ref1["historical_lowest_usd"]  # Atorvastatin has SPMC history
    bell = [n["title"] for n in client.get("/api/notifications", headers=staff).json()]
    assert any(t.startswith(f"New buyer request {ref} from _Test Buyer 0") for t in bell)

    # USECTA prepares the quote; nothing is visible to the buyer until it's sent.
    assert client.post(f"/api/buyer-admin/requests/{rid}/send", headers=staff).status_code == 422  # no prices
    items = d["items"]
    r = client.patch(f"/api/buyer-admin/requests/{rid}/quote", headers=staff, json={
        "items": [{"id": items[0]["id"], "our_price": 82.5, "lead_time": "3 weeks"},
                  {"id": items[1]["id"], "our_price": None, "quote_note": "Not available"}],
        "quote_valid_until": "2026-12-31", "quote_notes": "CIF Colombo"})
    assert r.status_code == 200
    doc = client.post(f"/api/buyer-admin/requests/{rid}/documents", headers=staff, data={"doc_type": "COA"},
                      files={"file": ("coa.pdf", PDF, "application/pdf")}).json()["documents"][0]
    mine = client.get(f"/api/buyer/requests/{rid}", headers=a).json()
    assert mine["items"][0]["our_price"] is None and mine["documents"] == [] and mine["quote_notes"] is None
    assert client.get(f"/api/buyer/files/{doc['id']}", headers=a).status_code == 404  # not sent yet

    r = client.post(f"/api/buyer-admin/requests/{rid}/send", headers=staff)
    assert r.status_code == 200 and r.json()["status"] == "quoted"
    mine = client.get(f"/api/buyer/requests/{rid}", headers=a).json()
    assert mine["status"] == "quoted" and mine["items"][0]["our_price"] == 82.5
    assert mine["items"][1]["quote_note"] == "Not available" and mine["quote_valid_until"] == "2026-12-31"
    assert [x["doc_label"] for x in mine["documents"]] == ["Certificate of Analysis (COA)"]
    assert client.get(f"/api/buyer/files/{doc['id']}", headers=a).content == PDF
    assert client.get(f"/api/buyer/files/{doc['id']}", headers=b).status_code == 404
    z = client.get(f"/api/buyer/requests/{rid}/documents.zip", headers=a)
    assert zipfile.ZipFile(io.BytesIO(z.content)).namelist() == ["coa.pdf"]
    body = client.get(f"/api/buyer/requests/{rid}", headers=a).text  # no SPMC data for buyers
    assert "matched_item" not in body and "historical_lowest" not in body and "SPMC" not in body

    # The buyer can no longer change files; they accept the quote.
    assert client.post(f"/api/buyer/requests/{rid}/files", headers=a,
                       files={"file": ("late.pdf", PDF, "application/pdf")}).status_code == 409
    r = client.post(f"/api/buyer/requests/{rid}/accept", headers=a)
    assert r.json()["status"] == "accepted" and r.json()["accepted_at"]
    assert client.post(f"/api/buyer/requests/{rid}/accept", headers=a).status_code == 409

    # Close / reopen, and blocking a buyer.
    assert client.post(f"/api/buyer-admin/requests/{rid}/close", headers=staff).json()["status"] == "closed"
    assert client.post(f"/api/buyer-admin/requests/{rid}/reopen", headers=staff).json()["status"] == "accepted"
    counts = client.get("/api/buyer-admin/summary", headers=staff).json()["counts"]
    assert counts.get("accepted", 0) >= 1
    buyer_id = client.get("/api/buyer/me", headers=a).json()["buyer"]["id"]
    client.patch(f"/api/buyer-admin/buyers/{buyer_id}", headers=staff, json={"status": "blocked"})
    assert client.get("/api/buyer/requests", headers=a).status_code == 403


def _docx(rows: list[list[str]]) -> bytes:
    """A minimal Word document holding one table."""
    cells = "".join(
        "<w:tr>" + "".join(f"<w:tc><w:p><w:r><w:t>{c}</w:t></w:r></w:p></w:tc>" for c in row) + "</w:tr>"
        for row in rows
    )
    xml = ('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
           f"<w:p><w:r><w:t>Our requirement</w:t></w:r></w:p><w:tbl>{cells}</w:tbl></w:body></w:document>")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


def test_upload_a_list_instead_of_typing(env):
    a = env["a"]
    parse = lambda name, data: client.post("/api/buyer/parse-items", headers=a, files={"file": (name, data)})  # noqa: E731
    r = parse("list.csv", b"Description,Qty,UOM,Target Price (USD),Grade\nParacetamol,500,kg,USD 4.20,BP 2024\n"
                          b"Ibuprofen,\"1,200 kg\",,,USP\n")
    assert r.status_code == 200, r.text
    assert r.json()["items"] == [
        {"item_name": "Paracetamol", "quantity": 500, "unit": "kg", "target_price": 4.2, "specification": "BP 2024"},
        {"item_name": "Ibuprofen", "quantity": 1200, "unit": "kg", "target_price": None, "specification": "USP"},
    ]
    import pandas as pd

    buf = io.BytesIO()
    pd.DataFrame({"Item": ["Metformin HCl"], "Quantity": ["2,000kg"], "Specification": ["BP"]}).to_excel(buf, index=False)
    assert parse("list.xlsx", buf.getvalue()).json()["items"][0] == {
        "item_name": "Metformin HCl", "quantity": 2000, "unit": "kg", "target_price": None, "specification": "BP"}
    doc = _docx([["No", "Product", "Quantity", "Unit"], ["1", "Amoxicillin Trihydrate", "750", "kg"], ["2", "Lactose", "", ""]])
    r = parse("list.docx", doc).json()
    assert [(i["item_name"], i["quantity"]) for i in r["items"]] == [("Amoxicillin Trihydrate", 750), ("Lactose", None)]
    assert r["warnings"] == ["1 item(s) have no quantity: please fill it in."]
    # A Word letter without a table: lines like "Paracetamol BP - 500 kg".
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                   "<w:body><w:p><w:r><w:t>Dear USECTA,</w:t></w:r></w:p>"
                   "<w:p><w:r><w:t>1. Paracetamol BP - 500 kg</w:t></w:r></w:p>"
                   "<w:p><w:r><w:t>2. Caffeine Anhydrous: 50 kgs</w:t></w:r></w:p></w:body></w:document>")
    r = parse("letter.docx", buf.getvalue()).json()
    assert [(i["item_name"], i["quantity"], i["unit"]) for i in r["items"]] == [
        ("Paracetamol BP", 500, "kg"), ("Caffeine Anhydrous", 50, "kg")]
    assert parse("x.txt", b"hello").status_code == 400
    assert parse("empty.csv", b"Name,Colour\n").status_code == 422
    assert client.post("/api/buyer/parse-items", headers=env["staff"],
                       files={"file": ("list.csv", b"Item\nX\n")}).status_code == 403  # buyers only


def test_source_from_suppliers(env):
    a, staff, db = env["a"], env["staff"], env["db"]
    rid = client.post("/api/buyer/requests", headers=a, json={
        **REQUEST, "documents_required": ["COA", "MSDS", "SPEC", "OTHER"]}).json()["id"]
    r = client.post(f"/api/buyer-admin/requests/{rid}/source", headers=staff)
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["tender_reference"].startswith("BR-") and not d["tender_published"]
    t = client.get(f"/api/portal-admin/tenders/{d['tender_id']}", headers=staff).json()
    assert t["tender_type"] == "private" and not t["published_to_portal"]
    assert [i["name"] for i in t["items"]] == ["Atorvastatin Calcium IP 2022", "Some Excipient"]
    assert t["items"][0]["specification"] == "Very fine powder"
    assert "_Test Buyer" not in (t["portal_title"] or "")  # suppliers never see the client
    # What the buyer needs = what to collect from suppliers (the COA comes with every quote).
    assert [(q["doc_type"], q["label"]) for q in t["requirements"]] == [
        ("MSDS", "Material Safety Data Sheet (MSDS)"), ("OTHER", "Specification sheet"), ("OTHER", "Stability data")]
    assert client.post(f"/api/buyer-admin/requests/{rid}/source", headers=staff).status_code == 409

    # A supplier offer is accepted and USECTA sets its margin in My Bids.
    item0 = d["items"][0]
    sup = Supplier(name=f"_Test Source Supplier {env['tag']}", email=f"src-{env['tag']}@example.com")
    db.add(sup)
    db.flush()
    db.add(SupplierOffer(tender_item_id=item0["sourcing"]["tender_item_id"], supplier_id=sup.id,
                         status="accepted", unit_price=75, currency="USD"))
    db.commit()
    client.patch(f"/api/bids/{d['tender_id']}", headers=staff, json={"default_margin_pct": 10})
    d = client.get(f"/api/buyer-admin/requests/{rid}", headers=staff).json()
    src = d["items"][0]["sourcing"]
    assert src["offers"] == 1 and src["supplier_price"] == 75 and src["bid_price"] == 82.5
    assert src["supplier_name"].startswith("_Test Source Supplier")
    assert d["items"][1]["sourcing"]["offers"] == 0
    # The buyer sees none of this.
    body = client.get(f"/api/buyer/requests/{rid}", headers=a).text
    assert "sourcing" not in body and "Source Supplier" not in body and "BR-" not in body


def test_delete_request(env):
    a, b, staff, db = env["a"], env["b"], env["staff"], env["db"]
    mk = lambda: client.post("/api/buyer/requests", headers=a, json=REQUEST).json()["id"]  # noqa: E731
    rid = mk()
    client.post(f"/api/buyer/requests/{rid}/files", headers=a, files={"file": ("spec.pdf", PDF, "application/pdf")})
    assert client.delete(f"/api/buyer/requests/{rid}", headers=b).status_code == 404  # not theirs
    assert client.delete(f"/api/buyer/requests/{rid}", headers=a).status_code == 204
    assert client.get(f"/api/buyer/requests/{rid}", headers=a).status_code == 404
    assert client.get(f"/api/buyer-admin/requests/{rid}", headers=staff).status_code == 404
    bell = [n for n in client.get("/api/notifications", headers=staff).json() if n["type"] == "buyer_request"]
    assert not any(n["link"] == f"/buyer-requests/{rid}" for n in bell)  # its notifications went too
    assert any(n["title"].startswith("Buyer request R-") and "deleted by _Test Buyer 0" in n["title"] for n in bell)

    # Admins can delete any request; other staff roles can't.
    rid = mk()
    analyst = User(email=f"analyst-{env['tag']}@example.com", name="_Test analyst", role="analyst",
                   password_hash="x", notification_prefs={})
    db.add(analyst)
    db.commit()
    try:
        ah = {"Authorization": f"Bearer {create_access_token(str(analyst.id), {'role': 'analyst'})}"}
        assert client.delete(f"/api/buyer-admin/requests/{rid}", headers=ah).status_code == 403
    finally:
        db.delete(analyst)
        db.commit()
    assert client.delete(f"/api/buyer-admin/requests/{rid}", headers=staff).status_code == 204
    assert client.get(f"/api/buyer/requests", headers=a).json() == []


def test_buyer_notifications(env):
    a, b, staff = env["a"], env["b"], env["staff"]
    rid = client.post("/api/buyer/requests", headers=a, json=REQUEST).json()["id"]
    assert client.get("/api/buyer/notifications", headers=a).json() == []
    item = client.get(f"/api/buyer-admin/requests/{rid}", headers=staff).json()["items"][0]["id"]
    client.patch(f"/api/buyer-admin/requests/{rid}/quote", headers=staff, json={"items": [{"id": item, "our_price": 50}]})
    client.post(f"/api/buyer-admin/requests/{rid}/send", headers=staff)
    client.post(f"/api/buyer-admin/requests/{rid}/send", headers=staff)  # re-sent after a change
    notes = client.get("/api/buyer/notifications", headers=a).json()
    titles = [n["title"] for n in notes]
    assert any(t.startswith("Your quote is ready: R-") for t in titles)
    assert any(t.startswith("Updated quote: R-") for t in titles)
    assert all(n["link"] == f"/buyer/requests/{rid}" for n in notes) and not any(n["read"] for n in notes)
    assert client.get("/api/buyer/notifications", headers=b).json() == []  # only their own
    assert client.post(f"/api/buyer/notifications/{notes[0]['id']}/read", headers=b).status_code == 404
    assert client.post(f"/api/buyer/notifications/{notes[0]['id']}/read", headers=a).json()["read"] is True
    client.post("/api/buyer/notifications/read-all", headers=a)
    assert all(n["read"] for n in client.get("/api/buyer/notifications", headers=a).json())
    # Deleted by USECTA: the old ones go, a notice (no link) stays.
    client.delete(f"/api/buyer-admin/requests/{rid}", headers=staff)
    notes = client.get("/api/buyer/notifications", headers=a).json()
    assert [(n["title"].split(" R-")[0], n["link"]) for n in notes] == [("Request", None)]
    assert notes[0]["title"].endswith("was removed by USECTA")
