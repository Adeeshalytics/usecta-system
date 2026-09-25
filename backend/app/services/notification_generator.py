"""Generate in-app notifications from tender/bond/document state.

Idempotent: a notification of the same (user, type, tender, title) is created once.
Runs lazily on notification fetch, so no scheduler is required in Phase 1.
"""
from datetime import date
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.price import ItemDocument, TenderItem, TraderQuote
from app.models.tender import BidBond, Tender
from app.models.user import Notification, User

DEFAULT_PREFS = {
    "deadline": True,
    "bid_bond_expiry": True,
    "doc_expiry": True,
    "quote_missing": True,
    "supplier_portal": True,  # new offers, documents and messages from suppliers
    "buyer_request": True,  # new buyer requests, accepted quotes, new buyers
}

DEADLINE_THRESHOLDS = [14, 7, 3, 1]
BOND_THRESHOLDS = [30, 14]
DOC_THRESHOLD = 30
QUOTE_NUDGE_WITHIN = 7


def _pref(user: User, key: str) -> bool:
    prefs = user.notification_prefs or {}
    return prefs.get(key, DEFAULT_PREFS.get(key, True))


def _exists(db: Session, user_id: UUID, type_: str, tender_id, title: str) -> bool:
    return (
        db.query(Notification.id)
        .filter(
            Notification.user_id == user_id,
            Notification.type == type_,
            Notification.related_tender_id == tender_id,
            Notification.title == title,
        )
        .first()
        is not None
    )


def _add(db: Session, user_id, type_, tender_id, title, message) -> Notification | None:
    if _exists(db, user_id, type_, tender_id, title):
        return None
    n = Notification(
        user_id=user_id,
        type=type_,
        title=title,
        message=message,
        related_tender_id=tender_id,
        read=False,
    )
    db.add(n)
    return n


def generate_for_user(db: Session, user: User) -> list[Notification]:
    today = date.today()
    created: list[Notification] = []

    tenders = (
        db.query(Tender).filter(Tender.status.in_(["active"])).all()
    )
    for t in tenders:
        # Deadline approaching
        if t.closing_date and _pref(user, "deadline"):
            days = (t.closing_date.date() - today).days
            if days in DEADLINE_THRESHOLDS:
                title = f"{t.reference} closes in {days} day{'s' if days != 1 else ''}"
                n = _add(db, user.id, "deadline", t.id, title,
                         f"Tender {t.reference} closing date is approaching.")
                if n:
                    created.append(n)

        # Missing quotes nudge
        if t.closing_date and _pref(user, "quote_missing"):
            days = (t.closing_date.date() - today).days
            if 0 <= days <= QUOTE_NUDGE_WITHIN:
                item_ids = [
                    r[0]
                    for r in db.query(TenderItem.id)
                    .filter(TenderItem.tender_id == t.id)
                    .all()
                ]
                missing = 0
                for iid in item_ids:
                    has_quote = (
                        db.query(TraderQuote.id)
                        .filter(TraderQuote.tender_item_id == iid)
                        .first()
                    )
                    if not has_quote:
                        missing += 1
                if missing > 0:
                    title = f"{t.reference}: {missing} item{'s' if missing != 1 else ''} still have no quotes"
                    n = _add(db, user.id, "quote_missing", t.id, title,
                             "Add trader quotes before the deadline.")
                    if n:
                        created.append(n)

    # Bid bond expiry
    if _pref(user, "bid_bond_expiry"):
        bonds = (
            db.query(BidBond)
            .filter(BidBond.expiry_date.isnot(None), BidBond.status == "active")
            .all()
        )
        for b in bonds:
            days = (b.expiry_date - today).days
            if days in BOND_THRESHOLDS:
                title = f"Bid bond expires in {days} days ({b.bank_name or 'bank'})"
                n = _add(db, user.id, "bid_bond_expiry", b.tender_id, title,
                         "A bid bond is nearing expiry.")
                if n:
                    created.append(n)

    # Document expiry
    if _pref(user, "doc_expiry"):
        docs = (
            db.query(ItemDocument, TenderItem)
            .join(TenderItem, TenderItem.id == ItemDocument.tender_item_id)
            .filter(ItemDocument.expiry_date.isnot(None))
            .all()
        )
        for doc, ti in docs:
            days = (doc.expiry_date - today).days
            if 0 <= days <= DOC_THRESHOLD:
                title = f"{doc.document_type} for {ti.raw_item_name or 'item'} expires {doc.expiry_date.isoformat()}"
                n = _add(db, user.id, "doc_expiry", ti.tender_id, title,
                         "A compliance document is nearing expiry.")
                if n:
                    created.append(n)

    if created:
        db.commit()
        for n in created:
            db.refresh(n)

    # Optional email delivery for newly created notifications.
    _maybe_email(user, created)
    return created


def _maybe_email(user: User, created: list[Notification]) -> None:
    if not created or not user.email:
        return
    from app.services import email_service

    if not email_service.is_configured():
        return
    for n in created:
        email_service.send_email(user.email, f"[USECTA] {n.title}", n.message or n.title)
