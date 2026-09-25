"""Test-wide settings. Tests must not depend on backend/.env: never send real
email and never call the internet."""
import pytest

from app.config import settings


@pytest.fixture(autouse=True, scope="session")
def _test_settings():
    old = settings.EMAIL_BACKEND, settings.FX_AUTO_UPDATE
    settings.EMAIL_BACKEND = "console"
    settings.FX_AUTO_UPDATE = False  # no internet calls from tests
    yield
    settings.EMAIL_BACKEND, settings.FX_AUTO_UPDATE = old
    # Staff bell notifications about the tests' throwaway suppliers and tenders.
    from app.database import SessionLocal
    from app.models.user import Notification

    db = SessionLocal()
    db.query(Notification).filter(Notification.type == "supplier_portal",
                                  Notification.title.ilike(r"%\_test%")).delete(synchronize_session=False)
    # Buyer request numbers used by the tests: continue after the real ones (R-0001, ...).
    from sqlalchemy import text

    db.execute(text("SELECT setval('buyer_request_number_seq', GREATEST((SELECT COALESCE(MAX(number), 0) "
                    "FROM buyer_requests), 1), (SELECT COUNT(*) > 0 FROM buyer_requests))"))
    db.commit()
    db.close()
