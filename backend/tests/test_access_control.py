"""Access control: the SPMC intelligence API is USECTA-staff only, and the
supplier portal API is supplier-only.

Runs against the database in DATABASE_URL. It creates a throwaway supplier
account and removes it afterwards; no other data is touched.

    DATABASE_URL=postgresql://spmc:spmc_pass@localhost:5434/spmc_tender pytest tests
"""
import asyncio
import io
import re
import uuid
import zipfile

import pytest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient

from app.config import settings
from app.core.security import create_access_token, hash_password
from app.database import SessionLocal
from app.main import app
from app.models.buyer import Buyer
from app.models.supplier import Supplier
from app.models.user import User
from app.services import storage

# Routes anyone may call (login, token refresh, own profile, health check,
# supplier / buyer sign-up and password reset).
PUBLIC_OR_SHARED = ("/api/auth/login", "/api/auth/refresh", "/api/auth/me", "/health")
PUBLIC_PREFIXES = ("/api/portal/auth/", "/api/buyer/auth/")
SUPPLIER_PREFIX = "/api/portal/"
BUYER_PREFIX = "/api/buyer/"  # not /api/buyer-admin (staff)
ROLES = ("staff", "supplier", "buyer")

client = TestClient(app)


@pytest.fixture(scope="module")
def tokens():
    db = SessionLocal()
    supplier = Supplier(name=f"_test supplier {uuid.uuid4().hex[:6]}", status="active")
    buyer = Buyer(name=f"_test buyer {uuid.uuid4().hex[:6]}", status="active")
    db.add_all([supplier, buyer])
    db.flush()
    sup_user = User(
        name="Test Supplier",
        email=f"test-supplier-{uuid.uuid4().hex[:8]}@example.com",
        password_hash=hash_password("x" * 12),
        role="supplier",
        supplier_id=supplier.id,
        email_verified=True,
        notification_prefs={},
    )
    buyer_user = User(
        name="Test Buyer",
        email=f"test-buyer-{uuid.uuid4().hex[:8]}@example.com",
        password_hash=hash_password("x" * 12),
        role="buyer",
        buyer_id=buyer.id,
        notification_prefs={},
    )
    db.add_all([sup_user, buyer_user])
    db.commit()
    staff = db.query(User).filter(User.role == "admin").first()
    yield {
        "supplier": create_access_token(str(sup_user.id), {"role": "supplier"}),
        "buyer": create_access_token(str(buyer_user.id), {"role": "buyer"}),
        "staff": create_access_token(str(staff.id), {"role": staff.role}),
    }
    db.delete(sup_user)
    db.delete(buyer_user)
    db.commit()
    db.delete(supplier)
    db.delete(buyer)
    db.commit()
    db.close()


def _kind(path: str) -> str | None:
    if path in PUBLIC_OR_SHARED or path.startswith(PUBLIC_PREFIXES):
        return None
    if path.startswith(SUPPLIER_PREFIX):
        return "supplier"
    if path.startswith(BUYER_PREFIX):
        return "buyer"
    return "staff"


def _routes(kind: str):
    for path, ops in app.openapi()["paths"].items():
        if _kind(path) != kind:
            continue
        for method in ops:
            yield method.upper(), re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)


def _staff_routes():
    return _routes("staff")


@pytest.mark.parametrize("kind", ROLES)
def test_every_route_rejects_the_other_roles(tokens, kind):
    routes = list(_routes(kind))
    assert len(routes) >= 10, kind
    leaks = []
    for other in ROLES:
        if other == kind:
            continue
        for method, path in routes:
            r = client.request(method, path, headers={"Authorization": f"Bearer {tokens[other]}"})
            if r.status_code != 403:
                leaks.append((other, method, path, r.status_code))
    assert not leaks, f"{kind} routes not refused for other roles: {leaks}"


@pytest.mark.parametrize("kind", ROLES)
def test_every_route_requires_login(kind):
    open_routes = [
        (m, p, r.status_code)
        for m, p in _routes(kind)
        if (r := client.request(m, p)).status_code != 401
    ]
    assert not open_routes, f"reachable without login: {open_routes}"


def test_staff_can_use_the_api(tokens):
    h = {"Authorization": f"Bearer {tokens['staff']}"}
    for path in ("/api/tenders", "/api/companies", "/api/items", "/api/analytics/overview"):
        assert client.get(path, headers=h).status_code == 200, path


def test_supplier_cannot_create_staff_users(tokens):
    r = client.post(
        "/api/auth/users",
        headers={"Authorization": f"Bearer {tokens['supplier']}"},
        json={"name": "x", "email": "x@example.com", "password": "secret123", "role": "admin"},
    )
    assert r.status_code == 403


def test_uploads_are_not_public():
    assert client.get("/uploads/documents/anything.pdf").status_code == 404


def _upload(data: bytes, name: str) -> UploadFile:
    return UploadFile(file=io.BytesIO(data), filename=name)


def test_storage_accepts_pdf_and_images_only(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    pdf = asyncio.run(storage.save_upload(_upload(b"%PDF-1.7 test", "coa.pdf"), "t"))
    assert pdf.content_type == "application/pdf" and pdf.key.endswith(".pdf")
    assert pdf.original_name == "coa.pdf" and "coa" not in pdf.key  # stored under a random name
    png = asyncio.run(storage.save_upload(_upload(b"\x89PNG\r\n\x1a\n...", "scan.png"), "t"))
    assert png.content_type == "image/png"
    with pytest.raises(HTTPException) as exc:  # extension says PDF, content is not
        asyncio.run(storage.save_upload(_upload(b"MZ\x90\x00 not a pdf", "evil.pdf"), "t"))
    assert exc.value.status_code == 415
    with pytest.raises(HTTPException):  # path traversal in a key
        storage.open_path("../../etc/passwd")


def test_storage_word_only_when_allowed(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))

    def docx(extra: str | None = None) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("word/document.xml", "<w:document/>")
            if extra:
                z.writestr(extra, "x")
        return buf.getvalue()

    with pytest.raises(HTTPException) as exc:  # supplier uploads: no Word files
        asyncio.run(storage.save_upload(_upload(docx(), "letter.docx"), "t"))
    assert exc.value.status_code == 415
    ok = asyncio.run(storage.save_upload(_upload(docx(), "letter.docx"), "t", allow_word=True))
    assert ok.key.endswith(".docx") and "wordprocessingml" in ok.content_type
    for bad in (docx("word/vbaProject.bin"), b"PK\x03\x04 not a zip"):  # macros / broken zip
        with pytest.raises(HTTPException):
            asyncio.run(storage.save_upload(_upload(bad, "letter.docx"), "t", allow_word=True))


def test_storage_size_limit(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "MAX_UPLOAD_MB", 1)
    big = b"%PDF-" + b"0" * (1024 * 1024)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(storage.save_upload(_upload(big, "big.pdf"), "t"))
    assert exc.value.status_code == 413
