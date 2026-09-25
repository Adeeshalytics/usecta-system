"""Shared supplier-offer logic for the supplier portal and the staff review side."""
from sqlalchemy.orm import Session

from app.core.timeutil import now_local
from app.models.item import Item
from app.models.portal import (
    DEFAULT_STAGE2,
    DOC_TYPES,
    STAGE1_REQUIRED,
    SUPPLIER_EDITABLE,
    DocumentRequirement,
    OfferDocument,
    OfferMessage,
    ReferenceDocument,
    SupplierOffer,
)
from app.models.price import ExchangeRate, TenderItem
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.user import STAFF_ROLES, Notification, User
from app.schemas.portal import DocumentOut, MessageOut, ReferenceOut, RequirementOut, RequirementStatus


def f(v) -> float | None:
    return float(v) if v is not None else None


def item_name(ti: TenderItem, item: Item | None) -> str:
    """The item as written in the tender. The Item Master link (item) is only
    used to pull price history, never to rename what suppliers and staff see."""
    return ti.raw_item_name or (item.canonical_name if item else f"Item {ti.item_number}")


def tender_title(t: Tender) -> str:
    return t.portal_title or "USECTA tender"


def tender_is_open(t: Tender) -> bool:
    """Open for new offers: published, still active, and before the portal deadline."""
    return (
        bool(t.published_to_portal)
        and t.status == "active"
        and (t.portal_deadline is None or now_local() <= t.portal_deadline)
    )


def current_documents(db: Session, offer_id) -> list[OfferDocument]:
    return (
        db.query(OfferDocument)
        .filter(OfferDocument.offer_id == offer_id, OfferDocument.is_current.is_(True))
        .order_by(OfferDocument.stage, OfferDocument.doc_type, OfferDocument.uploaded_at)
        .all()
    )


def missing_stage1(docs: list[OfferDocument]) -> list[str]:
    have = {d.doc_type for d in docs if d.stage == 1}
    return [t for t in STAGE1_REQUIRED if t not in have]


# ---------------------------------------------------------------- stage 2
def requirements(db: Session, tender_id) -> list[DocumentRequirement]:
    return (
        db.query(DocumentRequirement)
        .filter(DocumentRequirement.tender_id == tender_id)
        .order_by(DocumentRequirement.sort_order, DocumentRequirement.created_at)
        .all()
    )


def is_spmc(tender: Tender) -> bool:
    """SPMC tenders use the Supplier Approval Questionnaire; private ones don't."""
    return (tender.tender_type or "spmc") == "spmc"


def ensure_default_requirements(db: Session, tender: Tender) -> None:
    """Give an SPMC tender the standard stage-2 list the first time it is
    published. Private tenders start with none; staff add what they need."""
    if not is_spmc(tender):
        return
    if db.query(DocumentRequirement).filter(DocumentRequirement.tender_id == tender.id).first():
        return
    for i, (t, required, saq_part, trader_only) in enumerate(DEFAULT_STAGE2):
        db.add(DocumentRequirement(tender_id=tender.id, doc_type=t, label=DOC_TYPES[t], required=required,
                                   saq_part=saq_part, trader_only=trader_only, sort_order=i))


def applicable(reqs: list[DocumentRequirement], offer: SupplierOffer, supplier: Supplier,
               tender: Tender) -> list[DocumentRequirement]:
    """The requirements that apply to this offer: trader-only documents only for
    traders; on SPMC tenders, the SAQ and its parts only when the SAQ is needed.
    (On private tenders every document staff listed applies.)"""
    out = []
    for r in reqs:
        if is_spmc(tender) and (r.doc_type == "SAQ" or r.saq_part) and not offer.saq_required:
            continue
        if r.trader_only and supplier.business_type == "manufacturer":
            continue
        out.append(r)
    return out


def _stage2_by_requirement(docs: list[OfferDocument]) -> dict:
    return {d.requirement_id: d for d in docs if d.stage == 2 and d.requirement_id}


def _saq_doc(reqs: list[DocumentRequirement], by_req: dict) -> OfferDocument | None:
    saq = next((r for r in reqs if r.doc_type == "SAQ"), None)
    return by_req.get(saq.id) if saq else None


def _covered(offer: SupplierOffer, r: DocumentRequirement) -> bool:
    return r.saq_part and str(r.id) in (offer.saq_covered or [])


def stage2_status(reqs: list[DocumentRequirement], docs: list[OfferDocument],
                  offer: SupplierOffer) -> list[RequirementStatus]:
    """reqs: the applicable requirements (see applicable())."""
    by_req = _stage2_by_requirement(docs)
    return [
        RequirementStatus(
            **RequirementOut.model_validate(r).model_dump(),
            document=doc_out(by_req[r.id], {r.id: r.label}) if r.id in by_req else None,
            included_in_saq=_covered(offer, r),
        )
        for r in reqs
    ]


def _satisfied(r, by_req, saq_doc, offer, need_approved: bool) -> bool:
    ok = ("approved",) if need_approved else ("pending", "approved")
    doc = by_req.get(r.id)
    if doc and doc.review_status in ok:
        return True
    # Inside the SAQ: counts once the SAQ file itself is there (and approved).
    return _covered(offer, r) and saq_doc is not None and saq_doc.review_status in ok


def stage2_missing(reqs: list[DocumentRequirement], docs: list[OfferDocument], offer: SupplierOffer) -> list[str]:
    """Labels of required documents still to be provided (or to be replaced)."""
    by_req = _stage2_by_requirement(docs)
    saq_doc = _saq_doc(reqs, by_req)
    return [r.label for r in reqs if r.required and not _satisfied(r, by_req, saq_doc, offer, False)]


def stage2_all_approved(reqs: list[DocumentRequirement], docs: list[OfferDocument], offer: SupplierOffer) -> bool:
    by_req = _stage2_by_requirement(docs)
    saq_doc = _saq_doc(reqs, by_req)
    required_ok = all(_satisfied(r, by_req, saq_doc, offer, True) for r in reqs if r.required)
    uploaded = [by_req[r.id] for r in reqs if r.id in by_req]  # optional uploads get reviewed too
    return required_ok and all(d.review_status == "approved" for d in uploaded)


def can_upload_stage2(offer: SupplierOffer, doc: OfferDocument | None) -> bool:
    """Suppliers upload while collecting documents; approved files stay locked."""
    return offer.status == "accepted" and (doc is None or doc.review_status != "approved")


# ---------------------------------------------------------------- reference files
def reference_out(r: ReferenceDocument) -> ReferenceOut:
    return ReferenceOut(
        id=r.id, kind=r.kind, doc_type=r.doc_type,
        doc_label=DOC_TYPES.get(r.doc_type) if r.doc_type else None, title=r.title,
        original_name=r.original_name, content_type=r.content_type, size_bytes=r.size_bytes,
        uploaded_at=r.uploaded_at,
    )


def tender_references(db: Session, tender_id) -> list[ReferenceDocument]:
    return (
        db.query(ReferenceDocument)
        .filter(ReferenceDocument.kind == "tender", ReferenceDocument.tender_id == tender_id)
        .order_by(ReferenceDocument.uploaded_at)
        .all()
    )


def samples(db: Session) -> list[ReferenceDocument]:
    """The shared sample library, in document-list order (general ones last)."""
    order = {t: i for i, (t, *_) in enumerate(DEFAULT_STAGE2)}
    rows = db.query(ReferenceDocument).filter(ReferenceDocument.kind == "sample").all()
    return sorted(rows, key=lambda r: (order.get(r.doc_type, 99), r.title.lower()))


def samples_for(db: Session, reqs: list[DocumentRequirement]) -> list[ReferenceDocument]:
    """Samples for the documents an accepted offer is asked for, plus general ones."""
    types = {r.doc_type for r in reqs}
    return [s for s in samples(db) if s.doc_type is None or s.doc_type in types]


# ---------------------------------------------------------------- notifications
def notify_supplier(db: Session, offer: SupplierOffer, title: str, message: str | None = None) -> None:
    """In-portal notification for every active user of the offer's supplier."""
    for u in db.query(User).filter(User.supplier_id == offer.supplier_id, User.is_active.is_(True)):
        db.add(Notification(user_id=u.id, type="portal", title=title, message=message,
                            link=f"/supplier/offers/{offer.id}"))


STAFF_NOTIFY_TYPE = "supplier_portal"  # staff preference key and notification type


def notify_staff(db: Session, title: str, message: str | None = None, link: str | None = None,
                 type_: str = STAFF_NOTIFY_TYPE) -> None:
    """Bell notification for every active staff member who hasn't switched this
    kind of notification off (Settings). type_: supplier_portal / buyer_request."""
    for u in db.query(User).filter(User.role.in_(STAFF_ROLES), User.is_active.is_(True)):
        if (u.notification_prefs or {}).get(type_, True) is False:
            continue
        db.add(Notification(user_id=u.id, type=type_, title=title, message=message, link=link))


def notify_staff_about_offer(db: Session, offer: SupplierOffer, what: str, message: str | None = None) -> None:
    """e.g. "SPMC/03/2026 · Item 3: new offer from Acme Traders"."""
    ti = db.query(TenderItem).filter(TenderItem.id == offer.tender_item_id).first()
    t = db.query(Tender).filter(Tender.id == ti.tender_id).first() if ti else None
    s = db.query(Supplier).filter(Supplier.id == offer.supplier_id).first()
    where = f"{t.reference} · Item {ti.item_number}" if t and ti and ti.item_number else (t.reference if t else "Offer")
    notify_staff(db, f"{where}: {what} {s.name if s else 'a supplier'}", message,
                 f"/supplier-portal/offers/{offer.id}")


def missing_fields(offer: SupplierOffer, tender: Tender) -> list[str]:
    """Suppliers quote one price: USD per kg, L/C at sight, CIF Colombo. On SPMC
    tenders they also say whether USECTA knows the manufacturer (SAQ or not)."""
    missing = []
    if not offer.unit_price:
        missing.append("unit price")
    if is_spmc(tender) and offer.supplied_before is None:
        missing.append("whether you have supplied USECTA with this manufacturer before")
    return missing


def can_supplier_edit(offer: SupplierOffer, tender: Tender) -> bool:
    if offer.status not in SUPPLIER_EDITABLE:
        return False
    # A draft can only be worked on while the tender is open; when USECTA has
    # asked for changes, the supplier may respond even after the deadline.
    return offer.status == "changes_requested" or tender_is_open(tender)


def doc_out(d: OfferDocument, labels: dict | None = None) -> DocumentOut:
    """labels: requirement id -> label, so stage-2 files show what they answer."""
    return DocumentOut(
        id=d.id,
        doc_type=d.doc_type,
        doc_label=(labels or {}).get(d.requirement_id) or DOC_TYPES.get(d.doc_type, d.doc_type),
        stage=d.stage,
        original_name=d.original_name,
        content_type=d.content_type,
        size_bytes=d.size_bytes,
        version=d.version,
        uploaded_at=d.uploaded_at,
        requirement_id=d.requirement_id,
        review_status=d.review_status,
        review_note=d.review_note,
    )


def messages_out(db: Session, offer_id, supplier_view: bool) -> list[MessageOut]:
    rows = (
        db.query(OfferMessage, User)
        .outerjoin(User, User.id == OfferMessage.author_id)
        .filter(OfferMessage.offer_id == offer_id)
        .order_by(OfferMessage.created_at)
        .all()
    )
    out = []
    for m, u in rows:
        # Suppliers see "USECTA" rather than individual staff names.
        name = "USECTA" if (supplier_view and m.author_side == "staff") else (u.name if u else None)
        out.append(
            MessageOut(
                id=m.id, author_side=m.author_side, author_name=name, kind=m.kind,
                body=m.body, created_at=m.created_at,
            )
        )
    return out


def add_message(db: Session, offer: SupplierOffer, author: User | None, side: str, body: str,
                kind: str = "message") -> OfferMessage:
    msg = OfferMessage(offer_id=offer.id, author_id=author.id if author else None,
                       author_side=side, kind=kind, body=body)
    db.add(msg)
    return msg


def latest_rates(db: Session) -> dict[str, float]:
    rates = {"LKR": 1.0}
    for r in db.query(ExchangeRate).order_by(ExchangeRate.rate_date.asc()):
        rates[r.from_currency] = float(r.rate)  # later dates overwrite earlier ones
    return rates


def to_lkr(price, currency: str | None, rates: dict[str, float]) -> float | None:
    if price is None or not currency or currency not in rates:
        return None
    return round(float(price) * rates[currency], 2)
