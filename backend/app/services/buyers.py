"""Buyer portal: shared logic for the buyer side and the USECTA staff side."""
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.buyer import BUYER_DOC_TYPES, PAYMENT_TERMS, Buyer, BuyerFile, BuyerRequest, BuyerRequestItem
from app.core.timeutil import now_local
from app.models.item import Item
from app.models.portal import DocumentRequirement, SupplierOffer
from app.models.price import TenderItem
from app.models.tender import Tender
from app.schemas.buyer import (
    BuyerProfile,
    FileOut,
    ItemOut,
    PriceReference,
    RequestDetail,
    RequestSummary,
    StaffItemOut,
    StaffRequestDetail,
    StaffRequestRow,
    Sourcing,
)
from app.services.benchmarks import get_price_stats_bulk, previous_tender_lowest

# The buyer sees USECTA's prices and documents once the quote has been sent.
QUOTE_VISIBLE = ("quoted", "accepted", "closed")


def reference(r: BuyerRequest) -> str:
    return f"R-{r.number:04d}"


def _f(v) -> float | None:
    return float(v) if v is not None else None


def items(db: Session, r: BuyerRequest) -> list[BuyerRequestItem]:
    return (
        db.query(BuyerRequestItem).filter(BuyerRequestItem.request_id == r.id)
        .order_by(BuyerRequestItem.line_no).all()
    )


def files(db: Session, r: BuyerRequest, kind: str) -> list[BuyerFile]:
    return (
        db.query(BuyerFile).filter(BuyerFile.request_id == r.id, BuyerFile.kind == kind)
        .order_by(BuyerFile.uploaded_at).all()
    )


def file_out(f: BuyerFile) -> FileOut:
    return FileOut(
        id=f.id, kind=f.kind, doc_type=f.doc_type,
        doc_label=BUYER_DOC_TYPES.get(f.doc_type) if f.doc_type else None,
        request_item_id=f.request_item_id, original_name=f.original_name,
        content_type=f.content_type, size_bytes=f.size_bytes, uploaded_at=f.uploaded_at,
    )


def _item_out(it: BuyerRequestItem, show_quote: bool) -> dict:
    return dict(
        id=it.id, line_no=it.line_no, item_name=it.item_name, quantity=_f(it.quantity), unit=it.unit,
        target_price=_f(it.target_price), specification=it.specification,
        our_price=_f(it.our_price) if show_quote else None,
        lead_time=it.lead_time if show_quote else None,
        quote_note=it.quote_note if show_quote else None,
    )


def summary(db: Session, r: BuyerRequest, its: list[BuyerRequestItem] | None = None) -> dict:
    its = items(db, r) if its is None else its
    names = ", ".join(i.item_name for i in its[:3]) + (f" +{len(its) - 3} more" if len(its) > 3 else "")
    return dict(id=r.id, reference=reference(r), status=r.status, item_count=len(its), items_preview=names,
                created_at=r.created_at, quoted_at=r.quoted_at)


def _detail(db: Session, r: BuyerRequest, its, show_quote: bool) -> dict:
    return dict(
        **summary(db, r, its),
        payment_terms=r.payment_terms,
        payment_terms_label=(r.payment_terms_other if r.payment_terms == "OTHER" and r.payment_terms_other
                             else PAYMENT_TERMS.get(r.payment_terms)) if r.payment_terms else None,
        documents_required=list(r.documents_required or []),
        documents_labels=[BUYER_DOC_TYPES[d] for d in (r.documents_required or []) if d in BUYER_DOC_TYPES],
        documents_other=r.documents_other, notes=r.notes,
        spec_files=[file_out(f) for f in files(db, r, "spec")],
        documents=[file_out(f) for f in files(db, r, "document")] if show_quote else [],
        quote_valid_until=r.quote_valid_until if show_quote else None,
        quote_notes=r.quote_notes if show_quote else None,
        accepted_at=r.accepted_at,
    )


def buyer_detail(db: Session, r: BuyerRequest) -> RequestDetail:
    """What the buyer sees: their request, and USECTA's quote once it is sent."""
    its = items(db, r)
    show = r.status in QUOTE_VISIBLE and r.quoted_at is not None
    return RequestDetail(**_detail(db, r, its, show), items=[ItemOut(**_item_out(i, show)) for i in its])


def buyer_summary(db: Session, r: BuyerRequest) -> RequestSummary:
    return RequestSummary(**summary(db, r))


def staff_row(db: Session, r: BuyerRequest, b: Buyer) -> StaffRequestRow:
    return StaffRequestRow(**summary(db, r), buyer_id=b.id, buyer_name=b.name, contact_person=b.contact_person)


def staff_detail(db: Session, r: BuyerRequest) -> StaffRequestDetail:
    """Everything, plus SPMC price history for matched items (never shown to buyers)."""
    b = db.query(Buyer).filter(Buyer.id == r.buyer_id).first()
    its = items(db, r)
    master_ids = [i.item_id for i in its if i.item_id]
    names = {m.id: m.canonical_name for m in db.query(Item).filter(Item.id.in_(master_ids))} if master_ids else {}
    stats = get_price_stats_bulk(db, master_ids)
    latest = previous_tender_lowest(db, None, master_ids)
    sourcing = _sourcing(db, r, its)
    out = []
    for i in its:
        st = stats.get(str(i.item_id)) if i.item_id else None
        lt = latest.get(i.item_id) if i.item_id else None
        ref = PriceReference(
            matched_item=names.get(i.item_id),
            historical_lowest_usd=st.get("lowest_usd") if st else None,
            historical_lowest_tender=(st.get("lowest_price_detail") or {}).get("tender_reference") if st else None,
            latest_tender_lowest_usd=lt["price_usd"] if lt else None,
            latest_tender=lt["tender_reference"] if lt else None,
        )
        out.append(StaffItemOut(**_item_out(i, True), reference=ref, sourcing=sourcing.get(i.id)))
    t = db.query(Tender).filter(Tender.id == r.tender_id).first() if r.tender_id else None
    return StaffRequestDetail(
        **{**_detail(db, r, its, True), "documents": [file_out(f) for f in files(db, r, "document")]},
        items=out, buyer=BuyerProfile.model_validate(b), buyer_status=b.status, closed_at=r.closed_at,
        tender_id=t.id if t else None, tender_reference=t.reference if t else None,
        tender_published=bool(t and t.published_to_portal),
    )


def _sourcing(db: Session, r: BuyerRequest, its) -> dict:
    """request item id -> supplier offers and My Bids price for its tender item."""
    if not r.tender_id:
        return {}
    t = db.query(Tender).filter(Tender.id == r.tender_id).first()
    if not t:
        return {}
    from app.services import bids as bids_svc  # the My Bids sheet (supplier price + margin)

    rows = {row.tender_item_id: row for row in bids_svc.build_sheet(db, t).rows}
    linked = [i.tender_item_id for i in its if i.tender_item_id]
    counts = dict(
        db.query(SupplierOffer.tender_item_id, func.count(SupplierOffer.id))
        .filter(SupplierOffer.tender_item_id.in_(linked), SupplierOffer.status != "draft")
        .group_by(SupplierOffer.tender_item_id).all()
    ) if linked else {}
    out = {}
    for i in its:
        row = rows.get(i.tender_item_id) if i.tender_item_id else None
        if row is None:
            continue
        out[i.id] = Sourcing(
            tender_item_id=i.tender_item_id, offers=counts.get(i.tender_item_id, 0),
            supplier_name=row.supplier_name, supplier_price=row.supplier_price, margin_pct=row.margin_pct,
            bid_price=row.bid_price, currency=row.currency,
        )
    return out


# Buyer documents -> what to collect from suppliers after acceptance (the COA
# comes with every supplier quotation already).
_SUPPLIER_DOCS = {
    "MSDS": ("MSDS", "Material Safety Data Sheet (MSDS)"),
    "GMP": ("GMP", "GMP certificate(s)"),
    "DMF": ("DMF", "Drug Master File (DMF)"),
    "SPEC": ("OTHER", "Specification sheet"),
    "COO": ("OTHER", "Certificate of Origin"),
}


def source_from_suppliers(db: Session, r: BuyerRequest) -> Tender:
    """Make a private tender from the request's items, ready to publish to the
    supplier portal. The buyer's name is internal only: suppliers see the
    portal title, deadline and item specifications, never the client."""
    b = db.query(Buyer).filter(Buyer.id == r.buyer_id).first()
    its = items(db, r)
    ref = f"BR-{r.number:04d}"
    n = 2
    while db.query(Tender.id).filter(Tender.reference == ref).first():
        ref, n = f"BR-{r.number:04d}-{n}", n + 1
    names = ", ".join(i.item_name for i in its[:3]) + (" and more" if len(its) > 3 else "")
    t = Tender(
        reference=ref, tender_type="private", authority=b.name[:100], status="active",
        title=f"{b.name}: buyer request {reference(r)}",
        portal_title=f"Supply request: {names}"[:300],
        portal_deadline=now_local().replace(hour=17, minute=0, second=0, microsecond=0) + timedelta(days=7),
        notes=f"Made from buyer request {reference(r)} ({b.name}).",
    )
    db.add(t)
    db.flush()
    for i in its:
        ti = TenderItem(tender_id=t.id, item_id=i.item_id, item_number=i.line_no, raw_item_name=i.item_name,
                        quantity=i.quantity, unit=i.unit, specification=i.specification)
        db.add(ti)
        db.flush()
        i.tender_item_id = ti.id
    wanted = []
    for d in r.documents_required or []:
        if d in _SUPPLIER_DOCS:
            wanted.append(_SUPPLIER_DOCS[d])
        elif d == "OTHER":
            wanted.append(("OTHER", (r.documents_other or "Other documents")[:300]))
    for k, (doc_type, label) in enumerate(wanted):
        db.add(DocumentRequirement(tender_id=t.id, doc_type=doc_type, label=label, required=True, sort_order=k))
    r.tender_id = t.id
    return t


def own_request(db: Session, buyer_id, request_id) -> BuyerRequest:
    r = db.query(BuyerRequest).filter(BuyerRequest.id == request_id, BuyerRequest.buyer_id == buyer_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Request not found")
    return r


def delete_request(db: Session, r: BuyerRequest) -> None:
    """Delete a request with its items, files (also on disk) and the notifications
    pointing at it. A supplier tender made from it is kept (it may hold supplier
    offers); staff can delete that separately."""
    from app.models.user import Notification
    from app.services import storage

    keys = [f.storage_key for f in db.query(BuyerFile).filter(BuyerFile.request_id == r.id)]
    db.query(Notification).filter(
        Notification.link.in_([f"/buyer-requests/{r.id}", f"/buyer/requests/{r.id}"])
    ).delete(synchronize_session=False)
    db.delete(r)
    db.commit()
    for k in keys:
        storage.delete(k)


def notify_buyer(db: Session, buyer_id, title: str, message: str | None = None, link: str | None = None) -> None:
    """Bell notification for every active user of a buyer company (commit is the caller's)."""
    from app.models.user import Notification, User

    for u in db.query(User).filter(User.buyer_id == buyer_id, User.is_active.is_(True)):
        db.add(Notification(user_id=u.id, type="buyer", title=title, message=message, link=link))
