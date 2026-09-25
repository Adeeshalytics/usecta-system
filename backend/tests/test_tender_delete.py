"""Permanently deleting a tender removes everything under it: rows, uploaded
files, notifications, and its prices from the benchmarks. Admins only."""
import io
import uuid
from datetime import timedelta

import pytest
from fastapi import UploadFile
from fastapi.testclient import TestClient
from sqlalchemy import or_, text

from app.config import settings
from app.core.security import create_access_token, hash_password
from app.core.timeutil import now_local
from app.database import SessionLocal
from app.main import app
from app.models.bid import ItemBid
from app.models.item import Item
from app.models.portal import OfferDocument, ReferenceDocument, SupplierOffer
from app.models.price import HistoricalPrice, TenderItem, TraderQuote
from app.models.supplier import Supplier
from app.models.tender import BidBond, Tender
from app.models.user import Notification, User
from app.services import storage
from app.services.analytics_refresh import refresh_item_price_stats

client = TestClient(app)


def _save(name: str, folder: str) -> str:
    import asyncio

    up = UploadFile(file=io.BytesIO(b"%PDF-1.4 test"), filename=name)
    return asyncio.run(storage.save_upload(up, folder)).key


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path))
    db = SessionLocal()
    tag = uuid.uuid4().hex[:8]
    admin = db.query(User).filter(User.role == "admin").first()
    analyst = User(email=f"analyst-{tag}@example.com", name="_Test analyst", role="analyst",
                   password_hash=hash_password("x" * 12), is_active=True, email_verified=True, notification_prefs={})
    item = Item(canonical_name=f"_Test delete item {tag}")
    supplier = Supplier(name=f"_Test Delete Supplier {tag}", email=f"del-{tag}@example.com")
    t = Tender(reference=f"_TEST/DEL/{tag}", status="active", closing_date=now_local() + timedelta(days=5))
    db.add_all([analyst, item, supplier, t])
    db.flush()
    ti = TenderItem(tender_id=t.id, item_id=item.id, item_number=1, raw_item_name="_Test delete item",
                    quantity=10, unit="kg", bid_security_amount=1000)
    db.add(ti)
    db.flush()
    offer = SupplierOffer(tender_item_id=ti.id, supplier_id=supplier.id, status="accepted", unit_price=5, currency="USD")
    db.add_all([
        offer,
        HistoricalPrice(tender_id=t.id, item_id=item.id, unit_price=9, currency="USD", unit_price_lkr=2700,
                        unit_price_usd=9),
        TraderQuote(tender_item_id=ti.id, unit_price=6, currency="USD"),
        BidBond(tender_id=t.id, amount=500),
        ItemBid(tender_item_id=ti.id, margin_pct=5),
        Notification(user_id=admin.id, type="deadline", title="_Test deadline", related_tender_id=t.id),
    ])
    db.flush()
    keys = [_save("coa.pdf", "portal/test"), _save("ref.pdf", "reference/tender")]
    db.add_all([
        OfferDocument(offer_id=offer.id, doc_type="COA", stage=1, storage_key=keys[0], original_name="coa.pdf"),
        ReferenceDocument(kind="tender", tender_id=t.id, title="_Test ref", storage_key=keys[1]),
        Notification(user_id=admin.id, type="supplier_portal", title="_Test offer", link=f"/supplier-portal/offers/{offer.id}"),
    ])
    db.commit()
    refresh_item_price_stats(db)
    tid, item_id, supplier_id, analyst_id = t.id, item.id, supplier.id, analyst.id
    yield {"db": db, "t": t, "tid": tid, "ref": t.reference, "item_id": item_id, "supplier_id": supplier_id, "keys": keys, "offer": offer.id,
           "admin": {"Authorization": f"Bearer {create_access_token(str(admin.id), {'role': 'admin'})}"},
           "analyst": {"Authorization": f"Bearer {create_access_token(str(analyst.id), {'role': 'analyst'})}"}}
    db.rollback()
    db.query(Notification).filter(Notification.title.in_(["_Test deadline", "_Test offer"])).delete()
    db.query(Tender).filter(Tender.id == tid).delete()
    db.query(Item).filter(Item.id == item_id).delete()
    db.query(Supplier).filter(Supplier.id == supplier_id).delete()
    db.query(User).filter(User.id == analyst_id).delete()
    db.commit()
    db.close()


def test_delete_summary_and_guards(env):
    t = env["t"]
    s = client.get(f"/api/tenders/{t.id}/delete-summary", headers=env["admin"]).json()
    assert s == {"items": 1, "historical_prices": 1, "trader_quotes": 1, "supplier_offers": 1,
                 "supplier_documents": 1, "reference_files": 1, "bid_bonds": 2, "priced_bids": 1}
    url = f"/api/tenders/{t.id}"
    assert client.delete(url, headers=env["admin"]).status_code == 422  # no confirmation
    assert client.delete(url, headers=env["admin"], params={"confirm": "wrong"}).status_code == 422
    assert client.delete(url, headers=env["analyst"], params={"confirm": t.reference}).status_code == 403
    assert client.get(url, headers=env["admin"]).status_code == 200  # still there


def test_delete_removes_everything(env):
    db, tid, ref = env["db"], env["tid"], env["ref"]
    in_benchmarks = lambda: db.execute(text("SELECT count(*) FROM item_price_stats WHERE item_id = :i"),  # noqa: E731
                                       {"i": str(env["item_id"])}).scalar()
    assert in_benchmarks() == 1
    r = client.delete(f"/api/tenders/{tid}", headers=env["admin"], params={"confirm": ref})
    assert r.status_code == 204, r.text
    db.expire_all()
    assert db.query(Tender).filter(Tender.id == tid).count() == 0
    for model, where in ((TenderItem, TenderItem.tender_id == tid), (HistoricalPrice, HistoricalPrice.tender_id == tid),
                         (SupplierOffer, SupplierOffer.id == env["offer"]), (BidBond, BidBond.tender_id == tid),
                         (ReferenceDocument, ReferenceDocument.tender_id == tid)):
        assert db.query(model).filter(where).count() == 0, model.__name__
    assert db.query(Notification).filter(or_(Notification.related_tender_id == tid,
                                             Notification.link == f"/supplier-portal/offers/{env['offer']}")).count() == 0
    for k in env["keys"]:  # files removed from disk
        with pytest.raises(Exception):
            storage.open_path(k)
    assert in_benchmarks() == 0  # its price no longer counts
    # Shared records stay.
    assert db.query(Item).filter(Item.id == env["item_id"]).count() == 1
    assert db.query(Supplier).filter(Supplier.id == env["supplier_id"]).count() == 1
