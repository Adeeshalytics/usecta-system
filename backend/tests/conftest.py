"""Test-wide settings. Tests must not depend on backend/.env: never send real
email, and start with email verification off (tests that cover verification
switch it on themselves)."""
import pytest

from app.config import settings


@pytest.fixture(autouse=True, scope="session")
def _test_settings():
    old = settings.EMAIL_BACKEND, settings.REQUIRE_EMAIL_VERIFICATION, settings.FX_AUTO_UPDATE
    settings.EMAIL_BACKEND = "console"
    settings.REQUIRE_EMAIL_VERIFICATION = False
    settings.FX_AUTO_UPDATE = False  # no internet calls from tests
    yield
    settings.EMAIL_BACKEND, settings.REQUIRE_EMAIL_VERIFICATION, settings.FX_AUTO_UPDATE = old
    # Staff bell notifications about the tests' throwaway suppliers and tenders.
    from app.database import SessionLocal
    from app.models.user import Notification

    db = SessionLocal()
    db.query(Notification).filter(Notification.type == "supplier_portal",
                                  Notification.title.ilike(r"%\_test%")).delete(synchronize_session=False)
    db.commit()
    db.close()
