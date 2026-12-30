"""Staff change their own password in Settings: the current one is needed, and
every other device signed in to that account is signed out. Throwaway accounts."""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.core import ratelimit
from app.core.security import create_refresh_token, hash_password
from app.database import SessionLocal
from app.main import app
from app.models.user import User

client = TestClient(app)
OLD, NEW = "old-password-123", "a-much-better-one-9"
PUBLIC_DEFAULT = Settings.model_fields["SEED_ADMIN_PASSWORD"].default


@pytest.fixture
def staff():
    ratelimit._hits.clear()
    db = SessionLocal()
    user = User(name="_Test Staff", email=f"pw-{uuid.uuid4().hex[:8]}@example.com", role="viewer",
                password_hash=hash_password(OLD), email_verified=True)
    db.add(user)
    db.commit()
    yield user
    db.delete(user)
    db.commit()
    db.close()
    ratelimit._hits.clear()


def _login(user, password):
    return client.post("/api/auth/login", data={"username": user.email, "password": password})


def _headers(tokens):
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _change(tokens, current=OLD, new=NEW):
    return client.post("/api/auth/change-password", headers=_headers(tokens),
                       json={"current_password": current, "new_password": new})


def _works(tokens):
    return client.get("/api/tenders", headers=_headers(tokens)).status_code == 200


def test_change_password_and_sign_out_other_devices(staff):
    here, elsewhere = _login(staff, OLD).json(), _login(staff, OLD).json()
    assert _works(here) and _works(elsewhere)

    r = _change(here)
    assert r.status_code == 200, r.text
    assert _login(staff, OLD).status_code == 401
    assert _login(staff, NEW).status_code == 200
    # This device carries on with its new sign-in; the others are out for good.
    assert _works(r.json())
    assert not _works(elsewhere)
    assert client.post("/api/auth/refresh", json={"refresh_token": elsewhere["refresh_token"]}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": r.json()["refresh_token"]}).status_code == 200


def test_the_current_password_is_needed(staff):
    tokens = _login(staff, OLD).json()
    r = _change(tokens, current="not-the-password")
    # Not 401: the portal treats that as "signed out" and would send them to the sign-in page.
    assert r.status_code == 400 and "current password" in r.json()["detail"].lower()
    assert _login(staff, OLD).status_code == 200


@pytest.mark.parametrize("new, status", [("only-11-chr", 422), (PUBLIC_DEFAULT, 422), (OLD, 400)],
                         ids=["too short", "public default", "same as now"])
def test_poor_new_passwords_are_refused(staff, new, status):
    tokens = _login(staff, OLD).json()
    assert _change(tokens, new=new).status_code == status
    assert _login(staff, OLD).status_code == 200


def test_guessing_the_current_password_is_limited(staff):
    tokens = _login(staff, OLD).json()
    answers = [_change(tokens, current=f"guess-{n}").status_code for n in range(11)]
    assert answers == [400] * 10 + [429]


def test_long_lived_sign_ins_from_before_this_update_cannot_be_renewed(staff):
    """They carry no password mark, so a password change could not end them."""
    old_style = create_refresh_token(str(staff.id))
    assert client.post("/api/auth/refresh", json={"refresh_token": old_style}).status_code == 401
