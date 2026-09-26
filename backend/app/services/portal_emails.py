"""Supplier-portal emails. Business code calls these; delivery is handled by
email_service (console log today, Resend once the domain is verified)."""
from sqlalchemy.orm import Session

from app.config import settings
from app.models.portal import SupplierOffer
from app.models.price import TenderItem
from app.models.tender import Tender
from app.models.user import User
from app.services.email_service import send_email, staff_recipients

SIGNATURE = "\n\n— USECTA Supplier Portal\nThis is an automated message; please reply through the portal."


def _link(path: str) -> str:
    return f"{settings.PORTAL_BASE_URL.rstrip('/')}{path}"


def _supplier_emails(db: Session, supplier_id) -> list[str]:
    return [
        u.email
        for u in db.query(User).filter(User.supplier_id == supplier_id, User.is_active.is_(True))
    ]


def _offer_context(db: Session, offer: SupplierOffer) -> tuple[str, str]:
    """(item name, supplier portal title) for email subjects."""
    ti = db.query(TenderItem).filter(TenderItem.id == offer.tender_item_id).first()
    tender = db.query(Tender).filter(Tender.id == ti.tender_id).first() if ti else None
    item = f"Item {ti.item_number}" if ti and ti.item_number else "Tender item"
    return item, (tender.portal_title if tender and tender.portal_title else "USECTA tender")


def send_verification_email(user: User, raw_token: str) -> bool:
    link = _link(f"/supplier/verify-email?token={raw_token}")
    return send_email(
        user.email,
        "Verify your email for the USECTA Supplier Portal",
        f"Hello {user.name},\n\nPlease confirm your email address by opening this link:\n{link}\n\n"
        "The link is valid for 3 days." + SIGNATURE,
    )


def send_password_reset_email(user: User, raw_token: str) -> bool:
    link = _link(f"/supplier/reset-password?token={raw_token}")
    return send_email(
        user.email,
        "Reset your USECTA Supplier Portal password",
        f"Hello {user.name},\n\nA password reset was requested for your account. Open this link to "
        f"choose a new password:\n{link}\n\nThe link is valid for 2 hours. If you did not request "
        "this, you can ignore this email." + SIGNATURE,
    )


_STATUS_TEXT = {
    "accepted": "has been ACCEPTED. Please sign in to upload the supporting documents; sample letters "
    "and forms are on the offer page.",
    "rejected": "was not accepted.",
}


def send_quote_status_email(db: Session, offer: SupplierOffer) -> bool:
    """Tell the supplier the outcome of their offer (accepted / rejected). All
    intermediate steps reach suppliers as in-portal notifications instead."""
    item, tender = _offer_context(db, offer)
    note = f"\n\nNote from USECTA:\n{offer.decision_note}" if offer.decision_note else ""
    return send_email(
        _supplier_emails(db, offer.supplier_id),
        f"[{tender}] Your offer for {item}: {offer.status.replace('_', ' ')}",
        f"Your offer for {item} ({tender}) {_STATUS_TEXT.get(offer.status, offer.status)}{note}\n\n"
        f"View it here: {_link(f'/supplier/offers/{offer.id}')}" + SIGNATURE,
    )


def send_offer_message_email(db: Session, offer: SupplierOffer, body: str) -> bool:
    """Tell USECTA staff that a supplier posted a message on an offer."""
    item, tender = _offer_context(db, offer)
    return send_email(
        staff_recipients(),
        f"[Portal] Supplier message on {item} ({tender})",
        f"{body}\n\nOpen: {_link(f'/supplier-portal/offers/{offer.id}')}",
    )


def notify_staff_offer_submitted(db: Session, offer: SupplierOffer, supplier_name: str) -> bool:
    item, tender = _offer_context(db, offer)
    return send_email(
        staff_recipients(),
        f"[Portal] New offer from {supplier_name}: {item} ({tender})",
        f"{supplier_name} submitted an offer for {item} in {tender}.\n\n"
        f"Review it: {_link(f'/supplier-portal/offers/{offer.id}')}",
    )


def notify_staff_documents_submitted(db: Session, offer: SupplierOffer, supplier_name: str) -> bool:
    item, tender = _offer_context(db, offer)
    return send_email(
        staff_recipients(),
        f"[Portal] Documents submitted by {supplier_name}: {item} ({tender})",
        f"{supplier_name} submitted the supporting documents for {item} in {tender}.\n\n"
        f"Review them: {_link(f'/supplier-portal/offers/{offer.id}')}",
    )


# ---------------------------------------------------------------- buyer portal
BUYER_SIGNATURE = "\n\n— USECTA\nThis is an automated message. Sign in to the buyer portal to see your requests."


def send_buyer_password_reset_email(user: User, raw_token: str) -> bool:
    link = _link(f"/buyer/reset-password?token={raw_token}")
    return send_email(
        user.email,
        "Reset your USECTA buyer portal password",
        f"Hello {user.name},\n\nOpen this link to choose a new password:\n{link}\n\n"
        "The link is valid for 2 hours. If you did not ask for this, you can ignore this email." + BUYER_SIGNATURE,
    )


def send_buyer_quote_email(db: Session, request, reference: str) -> bool:
    """USECTA's quote for a buyer request is ready."""
    to = [u.email for u in db.query(User).filter(User.buyer_id == request.buyer_id, User.is_active.is_(True))]
    return send_email(
        to,
        f"USECTA quote for your request {reference}",
        f"Our quote for your request {reference} is ready, with the documents you asked for.\n\n"
        f"View it here: {_link(f'/buyer/requests/{request.id}')}" + BUYER_SIGNATURE,
    )


def notify_staff_buyer_request(buyer_name: str, reference: str, request_id, items: str) -> bool:
    return send_email(
        staff_recipients(),
        f"[Buyer] New request {reference} from {buyer_name}",
        f"{buyer_name} posted request {reference}: {items}\n\nOpen: {_link(f'/buyer-requests/{request_id}')}",
    )
