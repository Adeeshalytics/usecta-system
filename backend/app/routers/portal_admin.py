"""USECTA staff side of the supplier portal: publish tenders, review offers,
decide, message suppliers, manage supplier accounts. Staff-only (guard applied
in app.main)."""
import os
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.core.timeutil import utcnow
from app.database import get_db
from app.deps import require_staff
from app.models.item import Item
from app.models.manufacturer import Manufacturer
from app.models.portal import (
    DOC_TYPES,
    STAGE2_STATUSES,
    DocumentRequirement,
    OfferDocument,
    OfferMessage,
    ReferenceDocument,
    SupplierOffer,
)
from app.models.price import HistoricalPrice, LocalAgent, TenderItem
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.trader import Trader
from app.models.user import User
from app.schemas.portal import (
    AdminItemRow,
    AdminSupplierRow,
    AdminSupplierUpdate,
    AdminTenderPortal,
    BenchmarkRow,
    AskSeparately,
    Decision,
    DocReview,
    ItemSpecUpdate,
    MessageCreate,
    PortalSummary,
    PortalTenderSettings,
    ReferenceOut,
    RequirementIn,
    RequirementOut,
    SaqUpdate,
    StaffOfferDetail,
    StaffOfferRow,
    SupplierUserOut,
)
from app.services import offers as svc, portal_emails, storage
from app.services.zips import safe_name, zip_response

router = APIRouter(prefix="/api/portal-admin", tags=["portal-admin"])

_DECISION_STATUS = {"accept": "accepted", "reject": "rejected", "request_changes": "changes_requested",
                    "complete": "complete"}
_DECISION_TEXT = {"accept": "Offer accepted.", "reject": "Offer rejected.",
                  "request_changes": "Changes requested.", "complete": "Marked complete."}
# Offers waiting for a staff action.
_NEEDS_STAFF = ("submitted", "documents_submitted")


# ---------------------------------------------------------------- summary
@router.get("/summary", response_model=PortalSummary)
def summary(tender_id: UUID | None = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(SupplierOffer.status, func.count(SupplierOffer.id)).filter(SupplierOffer.status != "draft")
    if tender_id:
        q = q.join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id).filter(TenderItem.tender_id == tender_id)
    return PortalSummary(
        counts=dict(q.group_by(SupplierOffer.status).all()),
        awaiting_review=db.query(func.count(SupplierOffer.id)).filter(SupplierOffer.status.in_(_NEEDS_STAFF)).scalar(),
        published_tenders=db.query(func.count(Tender.id)).filter(Tender.published_to_portal.is_(True)).scalar(),
        suppliers=db.query(func.count(Supplier.id)).scalar(),
    )


# ---------------------------------------------------------------- publishing
def _tender(db: Session, tender_id: UUID) -> Tender:
    t = db.query(Tender).filter(Tender.id == tender_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tender not found")
    return t


def _tender_portal(db: Session, t: Tender) -> AdminTenderPortal:
    rates = svc.latest_rates(db)
    offers_by_item: dict = {}
    for o in (
        db.query(SupplierOffer)
        .join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id)
        .filter(TenderItem.tender_id == t.id, SupplierOffer.status != "draft")
    ):
        offers_by_item.setdefault(o.tender_item_id, []).append(o)
    items = []
    for ti, item in (
        db.query(TenderItem, Item)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .filter(TenderItem.tender_id == t.id)
        .order_by(TenderItem.item_number.asc().nullslast())
    ):
        offers = offers_by_item.get(ti.id, [])
        prices = [p for o in offers if o.status != "rejected"
                  if (p := svc.to_lkr(o.unit_price, o.currency, rates)) is not None]
        items.append(AdminItemRow(
            id=ti.id, item_number=ti.item_number, name=svc.item_name(ti, item),
            matched_item=item.canonical_name if item else None,
            raw_item_name=ti.raw_item_name, specification=ti.specification,
            quantity=svc.f(ti.quantity), unit=ti.unit, offer_count=len(offers),
            submitted_count=sum(o.status in _NEEDS_STAFF for o in offers),
            accepted_count=sum(o.status in STAGE2_STATUSES for o in offers),
            best_price_lkr=min(prices) if prices else None,
        ))
    return AdminTenderPortal(
        id=t.id, reference=t.reference, status=t.status, closing_date=t.closing_date,
        published_to_portal=t.published_to_portal, portal_title=t.portal_title,
        portal_intro=t.portal_intro, portal_deadline=t.portal_deadline, items=items,
        tender_type=t.tender_type or "spmc",
        requirements=[RequirementOut.model_validate(r) for r in svc.requirements(db, t.id)],
        references=[svc.reference_out(r) for r in svc.tender_references(db, t.id)],
    )


@router.get("/tenders/{tender_id}", response_model=AdminTenderPortal)
def get_tender_portal(tender_id: UUID, db: Session = Depends(get_db)):
    return _tender_portal(db, _tender(db, tender_id))


@router.patch("/tenders/{tender_id}", response_model=AdminTenderPortal)
def update_tender_portal(tender_id: UUID, body: PortalTenderSettings, db: Session = Depends(get_db)):
    t = _tender(db, tender_id)
    if body.published_to_portal and not t.published_to_portal and t.status != "active":
        raise HTTPException(status_code=422, detail=f"This tender is {t.status}; only active tenders can be published")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    if t.published_to_portal:
        missing = [label for label, v in (("a portal title", t.portal_title), ("a deadline", t.portal_deadline))
                   if not (v.strip() if isinstance(v, str) else v)]
        if missing:
            raise HTTPException(status_code=422, detail=f"To publish, set {' and '.join(missing)}")
        if not db.query(TenderItem).filter(TenderItem.tender_id == t.id).first():
            raise HTTPException(status_code=422, detail="Add tender items before publishing")
        svc.ensure_default_requirements(db, t)
    db.commit()
    db.refresh(t)
    return _tender_portal(db, t)


@router.put("/tenders/{tender_id}/requirements", response_model=AdminTenderPortal)
def set_requirements(tender_id: UUID, body: list[RequirementIn], db: Session = Depends(get_db)):
    """Replace the tender's stage-2 document list. Existing rows keep their id, so
    documents already uploaded against them stay linked."""
    t = _tender(db, tender_id)
    existing = {r.id: r for r in svc.requirements(db, t.id)}
    keep = set()
    for i, r in enumerate(body):
        row = existing.get(r.id) if r.id else None
        if r.id and not row:
            raise HTTPException(status_code=404, detail="Requirement not found")
        if not row:
            row = DocumentRequirement(tender_id=t.id)
            db.add(row)
        row.doc_type, row.label, row.required, row.sort_order = r.doc_type, r.label.strip(), r.required, i
        row.saq_part, row.trader_only = r.saq_part, r.trader_only
        db.flush()  # assigns the id of a new row
        keep.add(row.id)
    for rid, row in existing.items():
        if rid not in keep:
            db.delete(row)
    db.commit()
    return _tender_portal(db, t)


@router.patch("/tender-items/{item_id}", response_model=AdminItemRow)
def update_item_spec(item_id: UUID, body: ItemSpecUpdate, db: Session = Depends(get_db)):
    ti = db.query(TenderItem).filter(TenderItem.id == item_id).first()
    if not ti:
        raise HTTPException(status_code=404, detail="Item not found")
    ti.specification = (body.specification or "").strip() or None
    db.commit()
    row = next(r for r in _tender_portal(db, _tender(db, ti.tender_id)).items if r.id == ti.id)
    return row


# ---------------------------------------------------------------- offers
def _offer_query(db: Session):
    return (
        db.query(SupplierOffer, TenderItem, Item, Tender, Supplier)
        .join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .join(Tender, Tender.id == TenderItem.tender_id)
        .join(Supplier, Supplier.id == SupplierOffer.supplier_id)
        .filter(SupplierOffer.status != "draft")  # drafts are private to the supplier
    )


def _row(db: Session, o, ti, item, t, s, rates, counts=None) -> dict:
    docs, msgs = counts or (
        db.query(func.count(OfferDocument.id))
        .filter(OfferDocument.offer_id == o.id, OfferDocument.is_current.is_(True)).scalar(),
        db.query(func.count(OfferMessage.id))
        .filter(OfferMessage.offer_id == o.id, OfferMessage.kind == "message").scalar(),
    )
    return dict(
        id=o.id, status=o.status, supplier_id=s.id, supplier_name=s.name, tender_id=t.id,
        tender_reference=t.reference, tender_title=svc.tender_title(t), tender_item_id=ti.id,
        item_number=ti.item_number, item_name=svc.item_name(ti, item),
        matched_item=item.canonical_name if item else None,
        manufacturer_name=o.manufacturer_name, unit_price=svc.f(o.unit_price),
        tt_unit_price=svc.f(o.tt_unit_price), currency=o.currency,
        price_lkr=svc.to_lkr(o.unit_price, o.currency, rates), submitted_at=o.submitted_at,
        updated_at=o.updated_at, document_count=docs, message_count=msgs,
    )


@router.get("/offers", response_model=list[StaffOfferRow])
def list_offers(
    status: str | None = Query(default=None),
    tender_id: UUID | None = Query(default=None),
    tender_item_id: UUID | None = Query(default=None),
    db: Session = Depends(get_db),
):
    q = _offer_query(db)
    if status:
        q = q.filter(SupplierOffer.status == status)
    if tender_id:
        q = q.filter(Tender.id == tender_id)
    if tender_item_id:
        q = q.filter(TenderItem.id == tender_item_id)
    rows = q.all()
    ids = [r[0].id for r in rows]
    doc_counts = dict(
        db.query(OfferDocument.offer_id, func.count(OfferDocument.id))
        .filter(OfferDocument.offer_id.in_(ids), OfferDocument.is_current.is_(True))
        .group_by(OfferDocument.offer_id).all()
    ) if ids else {}
    msg_counts = dict(
        db.query(OfferMessage.offer_id, func.count(OfferMessage.id))
        .filter(OfferMessage.offer_id.in_(ids), OfferMessage.kind == "message")
        .group_by(OfferMessage.offer_id).all()
    ) if ids else {}
    rates = svc.latest_rates(db)
    out = [
        StaffOfferRow(**_row(db, *r, rates, (doc_counts.get(r[0].id, 0), msg_counts.get(r[0].id, 0))))
        for r in rows
    ]
    # Awaiting review first, then by item, then cheapest first.
    order = {"submitted": 0, "documents_submitted": 0, "changes_requested": 1, "accepted": 2,
             "complete": 3, "rejected": 4}
    out.sort(key=lambda r: (order.get(r.status, 9), r.tender_reference, r.item_number or 0,
                            r.price_lkr if r.price_lkr is not None else float("inf")))
    return out


def _benchmarks(db: Session, item_id) -> list[BenchmarkRow]:
    """Latest SPMC results for the item: lowest bid per tender + USECTA's bid."""
    if not item_id:
        return []
    usecta_ids = {a.id for a in db.query(LocalAgent)
                  .filter(LocalAgent.name.ilike(f"{settings.OWN_AGENT_NAME}%"))}
    rows = (
        db.query(HistoricalPrice, Tender)
        .join(Tender, Tender.id == HistoricalPrice.tender_id)
        .filter(HistoricalPrice.item_id == item_id)
        .all()
    )
    by_tender: dict = {}
    for hp, t in rows:
        by_tender.setdefault(t.id, (t, []))[1].append(hp)
    out = []
    for t, hps in sorted(by_tender.values(), key=lambda x: x[0].closing_date or utcnow(), reverse=True)[:4]:
        priced = [h for h in hps if h.unit_price_usd is not None]
        low = min(priced, key=lambda h: h.unit_price_usd) if priced else None  # lowest in USD
        ours = [h for h in priced if h.local_agent_id in usecta_ids]
        lowest_by = None
        if low:
            # Cleaned-up company names first (trader, then manufacturer, then agent).
            for model, fk, attr in ((Trader, low.trader_id, "company_name"),
                                    (Manufacturer, low.manufacturer_id, "name"),
                                    (LocalAgent, low.local_agent_id, "name")):
                if fk and (c := db.query(model).filter(model.id == fk).first()):
                    lowest_by = getattr(c, attr)
                    break
        out.append(BenchmarkRow(
            tender_reference=t.reference,
            lowest_price=svc.f(low.unit_price) if low else None,
            lowest_currency=low.currency if low else None,
            lowest_price_lkr=svc.f(low.unit_price_lkr) if low else None,
            lowest_price_usd=svc.f(low.unit_price_usd) if low else None,
            lowest_by=lowest_by,
            usecta_price_lkr=svc.f(min(ours, key=lambda h: h.unit_price_usd).unit_price_lkr) if ours else None,
            usecta_price_usd=svc.f(min(h.unit_price_usd for h in ours)) if ours else None,
        ))
    return out


def _detail(db: Session, offer_id: UUID) -> StaffOfferDetail:
    row = _offer_query(db).filter(SupplierOffer.id == offer_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Offer not found")
    o, ti, item, t, s = row
    docs = svc.current_documents(db, o.id)
    all_reqs = svc.requirements(db, t.id)
    reqs = svc.applicable(all_reqs, o, s, t) if o.status in STAGE2_STATUSES else []
    labels = {r.id: r.label for r in all_reqs}
    return StaffOfferDetail(
        **_row(db, o, ti, item, t, s, svc.latest_rates(db)),
        manufacturer_country=o.manufacturer_country, price_unit=o.price_unit, lead_time=o.lead_time,
        validity_date=o.validity_date, remarks=o.remarks,
        specification=ti.specification or ti.raw_item_name, quantity=svc.f(ti.quantity), unit=ti.unit,
        decided_at=o.decided_at, decision_note=o.decision_note, supplier_contact=s.contact_person,
        supplier_email=s.email, supplier_phone=s.phone, supplier_country=s.country,
        documents=[svc.doc_out(d, labels) for d in docs],
        messages=svc.messages_out(db, o.id, supplier_view=False),
        benchmarks=_benchmarks(db, ti.item_id),
        requirements=svc.stage2_status(reqs, docs, o),
        stage2_missing=svc.stage2_missing(reqs, docs, o),
        saq_required=o.saq_required,
        supplied_before=o.supplied_before,
        spmc=svc.is_spmc(t),
    )


def _offer_tender(db: Session, o: SupplierOffer) -> Tender:
    return (
        db.query(Tender).join(TenderItem, TenderItem.tender_id == Tender.id)
        .filter(TenderItem.id == o.tender_item_id).first()
    )


def _item_label(db: Session, o: SupplierOffer) -> str:
    ti = db.query(TenderItem).filter(TenderItem.id == o.tender_item_id).first()
    return f"Item {ti.item_number}" if ti and ti.item_number else "Your offer"


_NOTIFY_TITLE = {
    "accept": "offer accepted. Please upload the supporting documents.",
    "reject": "offer not accepted.",
    "request_changes": "USECTA asked for changes to your offer.",
    "complete": "offer complete. Thank you.",
}


@router.get("/offers/{offer_id}", response_model=StaffOfferDetail)
def get_offer(offer_id: UUID, db: Session = Depends(get_db)):
    return _detail(db, offer_id)


def _visible_offer(db: Session, offer_id: UUID) -> SupplierOffer:
    o = db.query(SupplierOffer).filter(SupplierOffer.id == offer_id, SupplierOffer.status != "draft").first()
    if not o:
        raise HTTPException(status_code=404, detail="Offer not found")
    return o


@router.post("/offers/{offer_id}/decision", response_model=StaffOfferDetail)
def decide(offer_id: UUID, body: Decision, staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    o = _visible_offer(db, offer_id)
    allowed_from = ("accepted", "documents_submitted") if body.action == "complete" else ("submitted",)
    if o.status not in allowed_from:
        raise HTTPException(status_code=409, detail="This offer can't be changed that way now")
    note = (body.note or "").strip() or None
    if body.action in ("reject", "request_changes") and not note:
        raise HTTPException(status_code=422, detail="Please add a note for the supplier")
    o.status = _DECISION_STATUS[body.action]
    o.decided_at = utcnow()
    o.decided_by = staff.id
    o.decision_note = note
    if body.action == "accept":  # the quotation documents were reviewed with the offer
        for d in svc.current_documents(db, o.id):
            if d.stage == 1:
                d.review_status = "approved"
        # SPMC: the supplier told us whether this manufacturer is new to USECTA.
        # Private tenders never use the SAQ.
        o.saq_required = svc.is_spmc(_offer_tender(db, o)) and not o.supplied_before
    text = _DECISION_TEXT[body.action] + (f"\n{note}" if note else "")
    svc.add_message(db, o, staff, "staff", text, kind="status")
    svc.notify_supplier(db, o, f"{_item_label(db, o)}: {_NOTIFY_TITLE[body.action]}", note)
    db.commit()
    db.refresh(o)
    # Email only for the outcomes; everything else is an in-portal notification.
    if body.action in ("accept", "reject"):
        portal_emails.send_quote_status_email(db, o)
    return _detail(db, o.id)


@router.patch("/offers/{offer_id}/saq", response_model=StaffOfferDetail)
def set_saq_required(offer_id: UUID, body: SaqUpdate, staff: User = Depends(require_staff),
                     db: Session = Depends(get_db)):
    """Turn the Supplier Approval Questionnaire on or off for an accepted offer."""
    o = _visible_offer(db, offer_id)
    if o.status not in ("accepted", "documents_submitted"):
        raise HTTPException(status_code=409, detail="The SAQ can only be changed while collecting documents")
    if not svc.is_spmc(_offer_tender(db, o)):
        raise HTTPException(status_code=409, detail="Private tenders don't use the SAQ")
    if o.saq_required == body.saq_required:
        return _detail(db, o.id)
    o.saq_required = body.saq_required
    if body.saq_required:
        o.status = "accepted"  # new documents to collect
        svc.add_message(db, o, staff, "staff",
                        "Please also provide the Supplier Approval Questionnaire and its documents.", kind="status")
        svc.notify_supplier(db, o, f"{_item_label(db, o)}: please provide the Supplier Approval Questionnaire.")
    else:
        svc.add_message(db, o, staff, "staff", "The Supplier Approval Questionnaire is not needed.", kind="status")
    db.commit()
    return _detail(db, o.id)


@router.post("/offers/{offer_id}/requirements/{requirement_id}/ask-separately", response_model=StaffOfferDetail)
def ask_separately(offer_id: UUID, requirement_id: UUID, body: AskSeparately,
                   staff: User = Depends(require_staff), db: Session = Depends(get_db)):
    """A document the supplier said is inside the SAQ isn't there: ask for it separately."""
    o = _visible_offer(db, offer_id)
    if o.status not in ("accepted", "documents_submitted"):
        raise HTTPException(status_code=409, detail="This offer's documents are not open for review")
    if str(requirement_id) not in (o.saq_covered or []):
        raise HTTPException(status_code=404, detail="This document is not marked as inside the SAQ")
    req = db.query(DocumentRequirement).filter(DocumentRequirement.id == requirement_id).first()
    o.saq_covered = [x for x in o.saq_covered if x != str(requirement_id)]
    o.status = "accepted"
    note = body.note.strip()
    svc.add_message(db, o, staff, "staff", f"Please upload separately: {req.label}\n{note}", kind="status")
    svc.notify_supplier(db, o, f"{_item_label(db, o)}: please upload {req.label} separately.", note)
    db.commit()
    return _detail(db, o.id)


@router.post("/offers/{offer_id}/messages", response_model=StaffOfferDetail, status_code=201)
def post_message(offer_id: UUID, body: MessageCreate, staff: User = Depends(require_staff),
                 db: Session = Depends(get_db)):
    o = _visible_offer(db, offer_id)
    svc.add_message(db, o, staff, "staff", body.body)
    svc.notify_supplier(db, o, f"{_item_label(db, o)}: new message from USECTA", body.body[:300])
    db.commit()
    return _detail(db, o.id)


@router.post("/documents/{doc_id}/review", response_model=StaffOfferDetail)
def review_document(doc_id: UUID, body: DocReview, staff: User = Depends(require_staff),
                    db: Session = Depends(get_db)):
    """Stage 2: approve a supporting document, or ask the supplier to replace it."""
    doc = db.query(OfferDocument).filter(OfferDocument.id == doc_id, OfferDocument.is_current.is_(True)).first()
    o = db.query(SupplierOffer).filter(SupplierOffer.id == doc.offer_id).first() if doc else None
    if not doc or doc.stage != 2 or not o:
        raise HTTPException(status_code=404, detail="Document not found")
    if o.status not in ("accepted", "documents_submitted"):
        raise HTTPException(status_code=409, detail="This offer's documents are not open for review")
    note = (body.note or "").strip() or None
    req = db.query(DocumentRequirement).filter(DocumentRequirement.id == doc.requirement_id).first()
    label = req.label if req else DOC_TYPES.get(doc.doc_type, doc.doc_type)
    if body.action == "replace":
        if not note:
            raise HTTPException(status_code=422, detail="Please tell the supplier what to fix")
        doc.review_status, doc.review_note = "replace_requested", note
        o.status = "accepted"  # back to collecting documents
        svc.add_message(db, o, staff, "staff", f"Replacement requested: {label}\n{note}", kind="status")
        svc.notify_supplier(db, o, f"{_item_label(db, o)}: please replace {label}.", note)
        db.commit()
        return _detail(db, o.id)

    doc.review_status, doc.review_note = "approved", note
    ti = db.query(TenderItem).filter(TenderItem.id == o.tender_item_id).first()
    supplier = db.query(Supplier).filter(Supplier.id == o.supplier_id).first()
    reqs = svc.applicable(svc.requirements(db, ti.tender_id), o, supplier, _offer_tender(db, o))
    completed = (
        o.status == "documents_submitted"
        and svc.stage2_all_approved(reqs, svc.current_documents(db, o.id), o)
    )
    if completed:
        o.status, o.decided_at, o.decided_by = "complete", utcnow(), staff.id
        svc.add_message(db, o, staff, "system", "All documents approved. Offer complete.", kind="status")
        svc.notify_supplier(db, o, f"{_item_label(db, o)}: {_NOTIFY_TITLE['complete']}")
    db.commit()
    return _detail(db, o.id)


# ---------------------------------------------------------------- zip downloads
def _offer_entries(db: Session, o: SupplierOffer, prefix: str, labels: dict) -> list[tuple[str, str]]:
    out = []
    for d in svc.current_documents(db, o.id):
        label = labels.get(d.requirement_id) or DOC_TYPES.get(d.doc_type, d.doc_type)
        ext = os.path.splitext(d.original_name or "")[1] or os.path.splitext(d.storage_key)[1]
        base = safe_name(os.path.splitext(d.original_name or d.doc_type)[0])
        out.append((f"{prefix}{safe_name(label)} - {base}{ext}", d.storage_key))
    return out


@router.get("/offers/{offer_id}/documents.zip")
def offer_documents_zip(offer_id: UUID, db: Session = Depends(get_db)):
    row = _offer_query(db).filter(SupplierOffer.id == offer_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Offer not found")
    o, ti, item, t, s = row
    labels = {r.id: r.label for r in svc.requirements(db, t.id)}
    name = safe_name(f"{t.reference} item {ti.item_number or ''} {s.name}")
    return zip_response(_offer_entries(db, o, "", labels), f"{name}.zip")


@router.get("/tenders/{tender_id}/documents.zip")
def tender_documents_zip(tender_id: UUID, db: Session = Depends(get_db)):
    """Every accepted offer's documents, as Item / Supplier / file."""
    t = _tender(db, tender_id)
    labels = {r.id: r.label for r in svc.requirements(db, t.id)}
    entries = []
    rows = (
        _offer_query(db).filter(Tender.id == t.id, SupplierOffer.status.in_(STAGE2_STATUSES))
        .order_by(TenderItem.item_number, Supplier.name).all()
    )
    for o, ti, item, _t, s in rows:
        folder = f"{ti.item_number or 0:02d} {safe_name(svc.item_name(ti, item))}/{safe_name(s.name)}/"
        entries += _offer_entries(db, o, folder, labels)
    return zip_response(entries, f"{safe_name(t.reference)} accepted offer documents.zip")


@router.get("/documents/{doc_id}/file")
def download_document(doc_id: UUID, db: Session = Depends(get_db)):
    doc = (
        db.query(OfferDocument)
        .join(SupplierOffer, SupplierOffer.id == OfferDocument.offer_id)
        .filter(OfferDocument.id == doc_id, SupplierOffer.status != "draft")
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return FileResponse(storage.open_path(doc.storage_key), media_type=doc.content_type,
                        filename=doc.original_name or doc.doc_type)


# ---------------------------------------------------------------- reference files
# Files USECTA gives suppliers: reference documents per tender and the shared
# sample library (sample letters, blank forms). PDF, images or Word.
def _reference(db: Session, ref_id: UUID) -> ReferenceDocument:
    r = db.query(ReferenceDocument).filter(ReferenceDocument.id == ref_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="File not found")
    return r


async def _store_reference(db: Session, staff: User, file: UploadFile, title: str, **fields) -> None:
    title = title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Please give the file a title")
    stored = await storage.save_upload(file, f"reference/{fields['kind']}", allow_word=True)
    db.add(ReferenceDocument(title=title[:300], storage_key=stored.key, original_name=stored.original_name,
                             content_type=stored.content_type, size_bytes=stored.size,
                             uploaded_by=staff.id, **fields))
    db.commit()


@router.get("/samples", response_model=list[ReferenceOut])
def list_samples(db: Session = Depends(get_db)):
    return [svc.reference_out(r) for r in svc.samples(db)]


@router.post("/samples", response_model=list[ReferenceOut], status_code=201)
async def upload_sample(
    title: str = Form(...),
    doc_type: str = Form(""),  # empty = general sample, offered with every accepted offer
    file: UploadFile = File(...),
    staff: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    if doc_type and doc_type not in DOC_TYPES:
        raise HTTPException(status_code=400, detail="Unknown document type")
    await _store_reference(db, staff, file, title, kind="sample", doc_type=doc_type or None)
    return [svc.reference_out(r) for r in svc.samples(db)]


@router.post("/tenders/{tender_id}/references", response_model=AdminTenderPortal, status_code=201)
async def upload_tender_reference(
    tender_id: UUID,
    title: str = Form(...),
    file: UploadFile = File(...),
    staff: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    t = _tender(db, tender_id)
    await _store_reference(db, staff, file, title, kind="tender", tender_id=t.id)
    return _tender_portal(db, t)


@router.delete("/references/{ref_id}", status_code=204)
def delete_reference(ref_id: UUID, db: Session = Depends(get_db)):
    r = _reference(db, ref_id)
    key = r.storage_key
    db.delete(r)
    db.commit()
    storage.delete(key)


@router.get("/references/{ref_id}/file")
def download_reference(ref_id: UUID, db: Session = Depends(get_db)):
    r = _reference(db, ref_id)
    return FileResponse(storage.open_path(r.storage_key), media_type=r.content_type,
                        filename=r.original_name or r.title)


# ---------------------------------------------------------------- suppliers
def _supplier_row(db: Session, s: Supplier) -> AdminSupplierRow:
    users = db.query(User).filter(User.supplier_id == s.id).order_by(User.created_at).all()
    return AdminSupplierRow(
        id=s.id, name=s.name, business_type=s.business_type, country=s.country, address=s.address,
        contact_person=s.contact_person, email=s.email, phone=s.phone, website=s.website,
        status=s.status, trader_id=s.trader_id, created_at=s.created_at,
        users=[SupplierUserOut.model_validate(u) for u in users],
        offer_count=db.query(func.count(SupplierOffer.id))
        .filter(SupplierOffer.supplier_id == s.id, SupplierOffer.status != "draft").scalar(),
    )


@router.get("/suppliers", response_model=list[AdminSupplierRow])
def list_suppliers(db: Session = Depends(get_db)):
    return [_supplier_row(db, s) for s in db.query(Supplier).order_by(Supplier.created_at.desc())]


@router.patch("/suppliers/{supplier_id}", response_model=AdminSupplierRow)
def update_supplier(supplier_id: UUID, body: AdminSupplierUpdate, db: Session = Depends(get_db)):
    s = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Supplier not found")
    data = body.model_dump(exclude_unset=True)
    if data.get("trader_id") and not db.query(Trader).filter(Trader.id == data["trader_id"]).first():
        raise HTTPException(status_code=404, detail="Trader not found")
    for k, v in data.items():
        setattr(s, k, v)
    db.commit()
    return _supplier_row(db, s)


@router.post("/suppliers/{supplier_id}/users/{user_id}/verify", response_model=AdminSupplierRow)
def verify_supplier_user(supplier_id: UUID, user_id: UUID, db: Session = Depends(get_db)):
    """Manually confirm a supplier user's email (e.g. while email delivery is off)."""
    u = db.query(User).filter(User.id == user_id, User.supplier_id == supplier_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="User not found")
    u.email_verified = True
    db.commit()
    return _supplier_row(db, db.query(Supplier).filter(Supplier.id == supplier_id).first())
