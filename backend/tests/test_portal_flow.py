"""End-to-end supplier portal workflow against the database in DATABASE_URL.

Creates a throwaway tender and two supplier accounts, walks the whole flow
(publish → sign-up → offer → documents → submit → review → changes → accept),
then deletes everything it created. Uploaded files go to a temp directory.
"""
import io
import uuid
import zipfile
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import ratelimit
from app.core.security import create_access_token
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.item import Item
from app.models.price import TenderItem
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.user import Notification, User
from app.services import auth_tokens

client = TestClient(app)
PDF = b"%PDF-1.4\n% test document\n"
PNG = b"\x89PNG\r\n\x1a\nfake image"


def docx() -> bytes:
    """A minimal Word document (a zip with word/document.xml)."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("word/document.xml", "<w:document/>")
    return buf.getvalue()


def h(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    old_upload_dir = settings.UPLOAD_DIR
    settings.UPLOAD_DIR = str(tmp_path_factory.mktemp("uploads"))
    ratelimit._hits.clear()
    db = SessionLocal()
    item = db.query(Item).filter(Item.canonical_name == "Amoxicillin Trihydrate").first()
    tender = Tender(reference=f"_TEST/{uuid.uuid4().hex[:8]}", title="SPMC secret title",
                    status="active", closing_date=now_local() + timedelta(days=30))
    db.add(tender)
    db.flush()
    items = [
        TenderItem(tender_id=tender.id, item_id=item.id if item else None, item_number=1,
                   raw_item_name="Amoxicillin Trihydrate BP 2024", quantity=500, unit="kg"),
        TenderItem(tender_id=tender.id, item_number=2, raw_item_name="Test Excipient USP", quantity=10, unit="kg"),
    ]
    db.add_all(items)
    db.commit()
    staff = db.query(User).filter(User.role == "admin").first()
    emails = [f"portal-test-{uuid.uuid4().hex[:8]}@example.com" for _ in range(2)]
    tokens = []
    for i, email in enumerate(emails):
        r = client.post("/api/portal/auth/register", json={
            "company_name": f"_Test Supplier {i}", "business_type": "trader", "country": "India",
            "contact_person": f"Tester {i}", "email": email, "password": "correct-horse-1",
        })
        assert r.status_code == 201, r.text
        tokens.append(r.json()["access_token"])
    yield {
        "tender": tender.id, "items": [i.id for i in items], "staff": create_access_token(str(staff.id), {"role": staff.role}),
        "a": tokens[0], "b": tokens[1], "emails": emails,
    }
    db.query(Tender).filter(Tender.id == tender.id).delete()
    user_ids = [u.id for u in db.query(User).filter(User.email.in_(emails))]
    db.query(Notification).filter(Notification.user_id.in_(user_ids)).delete(synchronize_session=False)
    db.query(Supplier).filter(Supplier.email.in_(emails)).delete(synchronize_session=False)
    db.commit()
    assert not db.query(User).filter(User.email.in_(emails)).count()
    db.close()
    settings.UPLOAD_DIR = old_upload_dir


def test_registration_rules(env):
    dup = client.post("/api/portal/auth/register", json={
        "company_name": "Dup", "business_type": "trader", "country": "India", "contact_person": "Xavier",
        "email": env["emails"][0].upper(), "password": "correct-horse-1",
    })
    assert dup.status_code == 400
    weak = client.post("/api/portal/auth/register", json={
        "company_name": "Weak", "business_type": "trader", "country": "India", "contact_person": "Xavier",
        "email": "weak@example.com", "password": "short",
    })
    assert weak.status_code == 422
    # Supplier login works case-insensitively and is refused on the staff API.
    r = client.post("/api/auth/login", data={"username": env["emails"][0].upper(), "password": "correct-horse-1"})
    assert r.status_code == 200
    assert client.get("/api/tenders", headers=h(r.json()["access_token"])).status_code == 403


def test_unpublished_tender_is_invisible(env):
    ids = [t["id"] for t in client.get("/api/portal/tenders", headers=h(env["a"])).json()]
    assert str(env["tender"]) not in ids
    assert client.get(f"/api/portal/tenders/{env['tender']}", headers=h(env["a"])).status_code == 404
    assert client.post(f"/api/portal/items/{env['items'][0]}/offers", headers=h(env["a"])).status_code == 404


def test_closed_tender_cannot_be_published(env):
    staff = h(env["staff"])
    closed = client.get("/api/tenders?status=closed", headers=staff).json()
    assert closed  # the real SPMC tenders are closed
    r = client.patch(f"/api/portal-admin/tenders/{closed[0]['id']}", headers=staff, json={
        "published_to_portal": True, "portal_title": "x", "portal_deadline": now_local().isoformat()})
    assert r.status_code == 422 and "only active tenders" in r.json()["detail"]
    assert client.get(f"/api/tenders/{closed[0]['id']}", headers=staff).json()["published_to_portal"] is False


def test_publish_requires_title_and_deadline(env):
    url = f"/api/portal-admin/tenders/{env['tender']}"
    assert client.patch(url, headers=h(env["staff"]), json={"published_to_portal": True}).status_code == 422
    r = client.patch(url, headers=h(env["staff"]), json={
        "published_to_portal": True, "portal_title": "Pharmaceutical APIs — Q4",
        "portal_intro": "Quote for any items you can supply.",
        "portal_deadline": (now_local() + timedelta(days=7)).isoformat(),
    })
    assert r.status_code == 200, r.text
    spec = client.patch(f"/api/portal-admin/tender-items/{env['items'][0]}", headers=h(env["staff"]),
                        json={"specification": "BP 2024, compacted, enzymatic process"})
    assert spec.json()["specification"].startswith("BP 2024")


def test_supplier_sees_neutral_tender_only(env):
    r = client.get(f"/api/portal/tenders/{env['tender']}", headers=h(env["a"]))
    assert r.status_code == 200
    # Items keep the tender's own wording (the Item Master link is only for prices).
    assert r.json()["items"][0]["name"] == "Amoxicillin Trihydrate BP 2024"
    body = r.text
    assert "Pharmaceutical APIs" in body and "enzymatic" in body
    assert "_TEST/" not in body and "SPMC secret title" not in body and "closing_date" not in body


def test_full_offer_lifecycle(env):
    a, b, staff = h(env["a"]), h(env["b"]), h(env["staff"])
    offer = client.post(f"/api/portal/items/{env['items'][0]}/offers", headers=a).json()
    oid = offer["id"]
    assert offer["status"] == "draft" and offer["missing_documents"] == ["COA", "QUOTATION"]

    # Drafts are private: staff don't see them, other suppliers can't reach them.
    assert all(o["id"] != oid for o in client.get("/api/portal-admin/offers", headers=staff).json())
    assert client.get(f"/api/portal/offers/{oid}", headers=b).status_code == 404

    r = client.post(f"/api/portal/offers/{oid}/submit", headers=a)
    assert r.status_code == 422 and "unit price" in r.json()["detail"]
    assert "supplied USECTA with this manufacturer" in r.json()["detail"]  # the question must be answered
    client.patch(f"/api/portal/offers/{oid}", headers=a, json={
        "manufacturer_name": "Aurobindo", "unit_price": 20.5, "tt_unit_price": 20.1, "currency": "USD",
        "lead_time": "6 weeks", "supplied_before": False,  # new manufacturer -> SAQ after acceptance
    })
    bad = client.post(f"/api/portal/offers/{oid}/documents", headers=a,
                      data={"doc_type": "COA"}, files={"file": ("coa.pdf", b"MZ not a pdf", "application/pdf")})
    assert bad.status_code == 415
    client.post(f"/api/portal/offers/{oid}/documents", headers=a,
                data={"doc_type": "COA"}, files={"file": ("coa.pdf", PDF, "application/pdf")})
    r = client.post(f"/api/portal/offers/{oid}/submit", headers=a)
    assert r.status_code == 422 and "Quotation" in r.json()["detail"]
    r = client.post(f"/api/portal/offers/{oid}/documents", headers=a,
                    data={"doc_type": "QUOTATION"}, files={"file": ("quote.png", PNG, "image/png")})
    doc_id = r.json()["documents"][0]["id"]
    r = client.post(f"/api/portal/offers/{oid}/submit", headers=a)
    assert r.status_code == 200 and r.json()["status"] == "submitted" and not r.json()["can_edit"]

    # Other supplier can't download this supplier's file; staff can.
    assert client.get(f"/api/portal/documents/{doc_id}/file", headers=b).status_code == 404
    assert client.get(f"/api/portal/documents/{doc_id}/file", headers=a).status_code == 200
    assert client.get(f"/api/portal-admin/documents/{doc_id}/file", headers=staff).status_code == 200
    # Submitted: locked for the supplier.
    assert client.patch(f"/api/portal/offers/{oid}", headers=a, json={"unit_price": 1}).status_code == 409

    # Staff review queue and detail (with SPMC benchmarks, staff-only).
    queue = client.get("/api/portal-admin/offers?status=submitted", headers=staff).json()
    row = next(o for o in queue if o["id"] == oid)
    assert row["price_lkr"] == pytest.approx(20.5 * 305, rel=0.2)
    detail = client.get(f"/api/portal-admin/offers/{oid}", headers=staff).json()
    assert detail["supplier_name"] == "_Test Supplier 0" and len(detail["documents"]) == 2
    assert isinstance(detail["benchmarks"], list)

    # Reject / request changes need a note; changes reopen the offer.
    decision = f"/api/portal-admin/offers/{oid}/decision"
    assert client.post(decision, headers=staff, json={"action": "reject"}).status_code == 422
    r = client.post(decision, headers=staff, json={"action": "request_changes", "note": "Please send a COA from 2025."})
    assert r.json()["status"] == "changes_requested"
    mine = client.get(f"/api/portal/offers/{oid}", headers=a).json()
    assert mine["can_edit"] and mine["decision_note"] == "Please send a COA from 2025."
    assert any(m["kind"] == "status" and m["author_name"] == "USECTA" for m in mine["messages"])

    # Supplier replaces the COA (kept as version 2) and resubmits.
    r = client.post(f"/api/portal/offers/{oid}/documents", headers=a,
                    data={"doc_type": "COA"}, files={"file": ("coa-2025.pdf", PDF, "application/pdf")})
    coa = next(d for d in r.json()["documents"] if d["doc_type"] == "COA")
    assert coa["version"] == 2 and coa["original_name"] == "coa-2025.pdf"
    assert client.post(f"/api/portal/offers/{oid}/submit", headers=a).json()["status"] == "submitted"

    # Messages both ways.
    assert client.post(f"/api/portal/offers/{oid}/messages", headers=a, json={"body": "  "}).status_code == 422
    client.post(f"/api/portal/offers/{oid}/messages", headers=a, json={"body": "New COA attached."})
    r = client.post(f"/api/portal-admin/offers/{oid}/messages", headers=staff, json={"body": "Thanks, reviewing."})
    assert [m["body"] for m in r.json()["messages"] if m["kind"] == "message"] == ["New COA attached.", "Thanks, reviewing."]

    r = client.post(decision, headers=staff, json={"action": "accept"})
    assert r.json()["status"] == "accepted"
    assert client.post(decision, headers=staff, json={"action": "reject", "note": "x"}).status_code == 409
    assert client.get(f"/api/portal/offers/{oid}", headers=a).json()["status"] == "accepted"
    assert client.delete(f"/api/portal/offers/{oid}", headers=a).status_code == 409

    tender_view = client.get(f"/api/portal-admin/tenders/{env['tender']}", headers=staff).json()
    item_row = next(i for i in tender_view["items"] if i["id"] == str(env["items"][0]))
    assert item_row["accepted_count"] == 1
    env["offer_id"] = oid


def test_stage2_documents(env, monkeypatch):
    a, b, staff = h(env["a"]), h(env["b"]), h(env["staff"])
    oid = env["offer_id"]
    sent = []  # (recipients, subject) of every email from here on
    monkeypatch.setattr("app.services.portal_emails.send_email",
                        lambda to, subject, body: sent.append((to, subject)) or True)

    # Publishing gave the tender the default stage-2 list; staff add one more.
    reqs = client.get(f"/api/portal-admin/tenders/{env['tender']}", headers=staff).json()["requirements"]
    assert [r["doc_type"] for r in reqs] == ["SAQ", "MFG_LICENSE", "GMP", "BUSINESS_LICENSE", "CERTIFICATIONS",
                                             "DMF", "PRODUCT_INFO", "MAL", "POA", "MSDS", "OTHER"]
    assert [r["doc_type"] for r in reqs if r["saq_part"]] == [
        "MFG_LICENSE", "GMP", "BUSINESS_LICENSE", "CERTIFICATIONS", "DMF", "PRODUCT_INFO"]
    r = client.put(f"/api/portal-admin/tenders/{env['tender']}/requirements", headers=staff,
                   json=reqs + [{"doc_type": "OTHER", "label": "Stability data", "required": True}])
    assert r.status_code == 200, r.text
    reqs = {x["label"]: x for x in r.json()["requirements"]}
    assert len(reqs) == 12
    L = {x["doc_type"]: x["label"] for x in r.json()["requirements"] if x["label"] != "Stability data"}

    # The offer was accepted as a first-time supplier/manufacturer pair, so the SAQ applies.
    offer = client.get(f"/api/portal/offers/{oid}", headers=a).json()
    assert offer["saq_required"] and offer["can_upload_documents"] and len(offer["requirements"]) == 12
    assert set(offer["stage2_missing"]) == {L["SAQ"], L["MFG_LICENSE"], L["GMP"], L["BUSINESS_LICENSE"], L["DMF"],
                                            L["MAL"], L["POA"], L["MSDS"], "Stability data"}
    assert all(d["review_status"] == "approved" for d in offer["documents"])  # stage 1 approved on accept

    # Stage-1 uploads are closed now; stage 2 goes through the requirement.
    assert client.post(f"/api/portal/offers/{oid}/documents", headers=a, data={"doc_type": "OTHER"},
                       files={"file": ("x.pdf", PDF, "application/pdf")}).status_code == 409
    assert client.post(f"/api/portal/offers/{oid}/submit-documents", headers=a).status_code == 422

    def upload(label, name, who=a):
        return client.post(f"/api/portal/offers/{oid}/requirements/{reqs[label]['id']}/document", headers=who,
                           files={"file": (name, PDF, "application/pdf")})

    def in_saq(label, included=True):
        return client.post(f"/api/portal/offers/{oid}/requirements/{reqs[label]['id']}/included-in-saq",
                           headers=a, json={"included": included})

    assert upload("Stability data", "x.pdf", who=b).status_code == 404  # not their offer
    assert in_saq(L["MAL"]).status_code == 400  # not part of the SAQ
    assert upload(L["SAQ"], "saq.pdf").status_code == 201
    for t in ("MFG_LICENSE", "GMP", "BUSINESS_LICENSE", "DMF"):
        assert in_saq(L[t]).status_code == 200
    for t in ("MAL", "POA", "MSDS"):
        assert upload(L[t], f"{t.lower()}.pdf").status_code == 201
    r = upload("Stability data", "stability.pdf")
    assert r.json()["stage2_missing"] == []
    assert sum(x["included_in_saq"] for x in r.json()["requirements"]) == 4
    r = client.post(f"/api/portal/offers/{oid}/submit-documents", headers=a)
    assert r.status_code == 200 and r.json()["status"] == "documents_submitted"
    assert upload("Stability data", "late.pdf").status_code == 409  # locked while USECTA reviews

    # Staff: the DMF isn't really inside the SAQ -> ask for it separately.
    ask = f"/api/portal-admin/offers/{oid}/requirements/{reqs[L['DMF']]['id']}/ask-separately"
    r = client.post(ask, headers=staff, json={"note": "The DMF is not in the SAQ file."})
    assert r.status_code == 200 and r.json()["status"] == "accepted"
    mine = client.get(f"/api/portal/offers/{oid}", headers=a).json()
    assert mine["stage2_missing"] == [L["DMF"]]
    r = upload(L["DMF"], "dmf-open-part.pdf")
    dmf = next(x for x in r.json()["requirements"] if x["label"] == L["DMF"])
    assert dmf["document"] and not dmf["included_in_saq"]
    assert client.post(f"/api/portal/offers/{oid}/submit-documents", headers=a).json()["status"] == "documents_submitted"

    detail = client.get(f"/api/portal-admin/offers/{oid}", headers=staff).json()
    docs = {x["label"]: x["document"] for x in detail["requirements"] if x["document"]}
    review = lambda label, body: client.post(f"/api/portal-admin/documents/{docs[label]['id']}/review",
                                             headers=staff, json=body)
    assert review(L["MSDS"], {"action": "replace"}).status_code == 422  # needs a note
    assert review(L["MSDS"], {"action": "replace", "note": "Please send the 2026 revision."}).json()["status"] == "accepted"
    assert upload(L["MAL"], "again.pdf").status_code == 201  # still pending, so replaceable
    docs[L["MSDS"]] = next(x for x in upload(L["MSDS"], "msds-2026.pdf").json()["requirements"]
                           if x["label"] == L["MSDS"])["document"]
    assert client.post(f"/api/portal/offers/{oid}/submit-documents", headers=a).json()["status"] == "documents_submitted"
    detail = client.get(f"/api/portal-admin/offers/{oid}", headers=staff).json()
    docs = {x["label"]: x["document"] for x in detail["requirements"] if x["document"]}
    for label in (L["SAQ"], L["MAL"], L["POA"], L["MSDS"], L["DMF"]):
        assert review(label, {"action": "approve"}).json()["status"] == "documents_submitted"
    r = review("Stability data", {"action": "approve"})
    assert r.json()["status"] == "complete"  # last one; the SAQ covers the other parts
    assert client.post(f"/api/portal-admin/offers/{oid}/decision", headers=staff,
                       json={"action": "complete"}).status_code == 409

    # Suppliers got in-portal notifications, not emails, for these steps.
    titles = [n["title"] for n in client.get("/api/portal/notifications", headers=a).json()]
    assert any("separately" in t for t in titles) and any("replace" in t for t in titles)
    assert any("complete" in t for t in titles)
    supplier_email = env["emails"][0]
    assert not [x for x in sent if supplier_email in (x[0] if isinstance(x[0], list) else [x[0]])]
    assert client.post("/api/portal/notifications/read-all", headers=a).status_code == 200
    assert not any(not n["read"] for n in client.get("/api/portal/notifications", headers=a).json())
    assert client.get("/api/portal/notifications", headers=b).json() == []  # others see none

    # Zip downloads (staff only).
    z = client.get(f"/api/portal-admin/offers/{oid}/documents.zip", headers=staff)
    assert z.status_code == 200 and z.headers["content-type"] == "application/zip"
    names = zipfile.ZipFile(io.BytesIO(z.content)).namelist()
    assert len(names) == 8 and any(n.startswith("Stability data - stability") for n in names)
    z = client.get(f"/api/portal-admin/tenders/{env['tender']}/documents.zip", headers=staff)
    names = zipfile.ZipFile(io.BytesIO(z.content)).namelist()
    assert names and all(n.startswith("01 Amoxicillin Trihydrate BP 2024/_Test Supplier 0/") for n in names)
    assert client.get(f"/api/portal-admin/offers/{oid}/documents.zip", headers=a).status_code == 403


def test_reference_documents_and_samples(env):
    a, b, staff = h(env["a"]), h(env["b"]), h(env["staff"])
    oid = env["offer_id"]  # accepted (and completed) in the tests above
    created = []

    def sample(title, doc_type, name, data, mime="application/pdf"):
        r = client.post("/api/portal-admin/samples", headers=staff, data={"title": title, "doc_type": doc_type},
                        files={"file": (name, data, mime)})
        if r.status_code == 201:
            created.append(next(x["id"] for x in r.json() if x["title"] == title))
        return r

    try:
        # Tender reference document: staff upload, suppliers see it under the tender.
        r = client.post(f"/api/portal-admin/tenders/{env['tender']}/references", headers=staff,
                        data={"title": "Tender instructions"}, files={"file": ("instructions.pdf", PDF, "application/pdf")})
        assert r.status_code == 201, r.text
        ref = r.json()["references"][0]
        created.append(ref["id"])
        seen = client.get(f"/api/portal/tenders/{env['tender']}", headers=b).json()["references"]
        assert [x["title"] for x in seen] == ["Tender instructions"]
        assert client.get(f"/api/portal/references/{ref['id']}/file", headers=b).content == PDF

        # Sample library: PDF or Word; titles required; known document types only.
        mal = "_Test sample MAL"
        assert sample(mal, "MAL", "mal.docx", docx(),
                      "application/vnd.openxmlformats-officedocument.wordprocessingml.document").status_code == 201
        assert sample("_Test sample general", "", "guide.pdf", PDF).status_code == 201
        assert sample("_Test sample COA", "COA", "coa.pdf", PDF).status_code == 201  # not asked for after acceptance
        assert sample("_Test bad type", "NOPE", "x.pdf", PDF).status_code == 400
        assert sample("  ", "MAL", "x.pdf", PDF).status_code == 422
        assert sample("_Test exe", "MAL", "x.pdf", b"MZ\x90\x00").status_code == 415
        lib = {x["title"]: x for x in client.get("/api/portal-admin/samples", headers=staff).json()}
        assert lib[mal]["doc_label"] == "Manufacturer Authorization Letter" and lib[mal]["original_name"] == "mal.docx"

        # Samples come with an accepted offer: the matching ones plus general ones.
        offer = client.get(f"/api/portal/offers/{oid}", headers=a).json()
        titles = {x["title"] for x in offer["samples"]}
        assert {mal, "_Test sample general"} <= titles and "_Test sample COA" not in titles
        z = client.get(f"/api/portal/offers/{oid}/samples.zip", headers=a)
        assert z.status_code == 200
        names = zipfile.ZipFile(io.BytesIO(z.content)).namelist()
        assert "_Test sample MAL.docx" in names and "_Test sample general.pdf" in names
        assert client.get(f"/api/portal/offers/{oid}/samples.zip", headers=b).status_code == 404  # not theirs
        assert client.get(f"/api/portal/references/{lib[mal]['id']}/file", headers=a).status_code == 200
        # Supplier b has no accepted offer yet, so no samples.
        assert client.get(f"/api/portal/references/{lib[mal]['id']}/file", headers=b).status_code == 404
        draft = client.post(f"/api/portal/items/{env['items'][1]}/offers", headers=a).json()
        assert draft["samples"] == []
        assert client.get(f"/api/portal/offers/{draft['id']}/samples.zip", headers=a).status_code == 409
        client.delete(f"/api/portal/offers/{draft['id']}", headers=a)
    finally:
        for rid in created:  # the sample library is shared: leave only real files behind
            assert client.delete(f"/api/portal-admin/references/{rid}", headers=staff).status_code == 204
    assert client.get(f"/api/portal/tenders/{env['tender']}", headers=b).json()["references"] == []
    assert client.get(f"/api/portal/references/{ref['id']}/file", headers=b).status_code == 404


def test_supplied_before_skips_saq(env):
    a, staff = h(env["a"]), h(env["staff"])
    # The supplier says they have supplied USECTA with this manufacturer before -> no SAQ.
    oid = client.post(f"/api/portal/items/{env['items'][1]}/offers", headers=a).json()["id"]
    # Only the price (USD/kg, L/C at sight, CIF Colombo) and the yes/no answer are asked for.
    r = client.patch(f"/api/portal/offers/{oid}", headers=a, json={"unit_price": 3.1, "supplied_before": True})
    assert r.json()["currency"] == "USD" and r.json()["price_unit"] == "kg"
    for dt in ("COA", "QUOTATION"):
        client.post(f"/api/portal/offers/{oid}/documents", headers=a, data={"doc_type": dt},
                    files={"file": (f"{dt}.pdf", PDF, "application/pdf")})
    assert client.post(f"/api/portal/offers/{oid}/submit", headers=a).status_code == 200
    assert client.get(f"/api/portal-admin/offers/{oid}", headers=staff).json()["supplied_before"] is True
    r = client.post(f"/api/portal-admin/offers/{oid}/decision", headers=staff, json={"action": "accept"})
    assert r.json()["saq_required"] is False
    labels = [x["label"] for x in client.get(f"/api/portal/offers/{oid}", headers=a).json()["requirements"]]
    assert not any("Questionnaire" in l or "Drug Master" in l for l in labels) and "Stability data" in labels
    # Staff can still switch the SAQ on if the answer was wrong.
    r = client.patch(f"/api/portal-admin/offers/{oid}/saq", headers=staff, json={"saq_required": True})
    assert r.json()["saq_required"] and any("Questionnaire" in x["label"] for x in r.json()["requirements"])


def test_draft_can_be_deleted_and_deadline_closes_tender(env):
    a, staff = h(env["a"]), h(env["staff"])
    oid = client.post(f"/api/portal/items/{env['items'][1]}/offers", headers=a).json()["id"]
    assert client.delete(f"/api/portal/offers/{oid}", headers=a).status_code == 204
    client.patch(f"/api/portal-admin/tenders/{env['tender']}", headers=staff,
                 json={"portal_deadline": (now_local() - timedelta(hours=1)).isoformat()})
    r = client.post(f"/api/portal/items/{env['items'][1]}/offers", headers=a)
    assert r.status_code == 409
    listing = client.get("/api/portal/tenders", headers=a).json()
    assert next(t for t in listing if t["id"] == str(env["tender"]))["is_open"] is False


def test_email_verification_and_password_reset(env, monkeypatch):
    db = SessionLocal()
    user = db.query(User).filter(User.email == env["emails"][1]).first()
    assert user.email_verified is False
    monkeypatch.setattr(settings, "REQUIRE_EMAIL_VERIFICATION", True)
    assert client.get("/api/portal/tenders", headers=h(env["b"])).status_code == 403
    assert client.get("/api/portal/me", headers=h(env["b"])).status_code == 200  # account pages still work

    raw = auth_tokens.issue(db, user, auth_tokens.VERIFY_EMAIL)
    db.commit()
    assert client.post("/api/portal/auth/verify-email", json={"token": raw}).status_code == 200
    assert client.post("/api/portal/auth/verify-email", json={"token": raw}).status_code == 400  # single use
    assert client.get("/api/portal/tenders", headers=h(env["b"])).status_code == 200

    assert client.post("/api/portal/auth/forgot-password", json={"email": "nobody@example.com"}).status_code == 200
    raw = auth_tokens.issue(db, user, auth_tokens.RESET_PASSWORD)
    db.commit()
    assert client.post("/api/portal/auth/reset-password",
                       json={"token": raw, "password": "a-new-password-9"}).status_code == 200
    assert client.post("/api/auth/login", data={"username": env["emails"][1], "password": "a-new-password-9"}).status_code == 200
    assert client.post("/api/auth/login", data={"username": env["emails"][1], "password": "correct-horse-1"}).status_code == 401
    db.close()


def test_blocked_supplier_loses_access(env):
    staff = h(env["staff"])
    sup = next(s for s in client.get("/api/portal-admin/suppliers", headers=staff).json()
               if s["email"] == env["emails"][1])
    client.patch(f"/api/portal-admin/suppliers/{sup['id']}", headers=staff, json={"status": "blocked"})
    assert client.get("/api/portal/tenders", headers=h(env["b"])).status_code == 403
    assert client.get("/api/portal/me", headers=h(env["b"])).status_code == 403
    client.patch(f"/api/portal-admin/suppliers/{sup['id']}", headers=staff, json={"status": "active"})
    assert client.get("/api/portal/me", headers=h(env["b"])).status_code == 200
