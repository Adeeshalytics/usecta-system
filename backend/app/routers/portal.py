"""Supplier portal API. Every query here is scoped to the signed-in user's
supplier company; nothing from the SPMC intelligence side is exposed.

account_router: profile + verification (email verification not required).
router:         tenders, offers, documents, messages (verification required
                once REQUIRE_EMAIL_VERIFICATION is on).
Both guards are applied where the routers are registered in app.main.
"""
import os
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.core import ratelimit
from app.core.timeutil import utcnow
from app.database import get_db
from app.deps import require_supplier, require_supplier_account
from app.models.item import Item
from app.models.portal import (
    STAGE2_STATUSES,
    DocumentRequirement,
    OfferDocument,
    ReferenceDocument,
    SupplierOffer,
)
from app.models.price import TenderItem
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.user import Notification, User
from app.schemas.portal import (
    MessageCreate,
    MyOfferBrief,
    OfferDetail,
    OfferFields,
    OfferOut,
    PortalItem,
    PortalMe,
    PortalTenderDetail,
    PortalTenderSummary,
    IncludedInSaq,
    PortalNotificationOut,
    SupplierProfile,
    SupplierProfileUpdate,
)
from app.services import auth_tokens, offers as svc, portal_emails, storage
from app.services.zips import safe_name, zip_response

account_router = APIRouter(prefix="/api/portal", tags=["portal"])
router = APIRouter(prefix="/api/portal", tags=["portal"])

# Documents a supplier may attach while quoting (stage 1).
STAGE1_UPLOADABLE = ("COA", "QUOTATION", "OTHER")


# ---------------------------------------------------------------- account
def _supplier(db: Session, user: User) -> Supplier:
    return db.query(Supplier).filter(Supplier.id == user.supplier_id).first()


@account_router.get("/me", response_model=PortalMe)
def me(user: User = Depends(require_supplier_account), db: Session = Depends(get_db)):
    return PortalMe(
        user_id=user.id,
        name=user.name,
        email=user.email,
        email_verified=user.email_verified,
        verification_required=settings.REQUIRE_EMAIL_VERIFICATION,
        supplier=SupplierProfile.model_validate(_supplier(db, user)),
    )


@account_router.patch("/profile", response_model=SupplierProfile)
def update_profile(
    body: SupplierProfileUpdate,
    user: User = Depends(require_supplier_account),
    db: Session = Depends(get_db),
):
    supplier = _supplier(db, user)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(supplier, k, v)
    db.commit()
    db.refresh(supplier)
    return supplier


@account_router.post(
    "/resend-verification", dependencies=[Depends(ratelimit.limit("resend-verify", 3, 3600))]
)
def resend_verification(user: User = Depends(require_supplier_account), db: Session = Depends(get_db)):
    if user.email_verified:
        return {"status": "Your email is already verified."}
    raw = auth_tokens.issue(db, user, auth_tokens.VERIFY_EMAIL)
    db.commit()
    portal_emails.send_verification_email(user, raw)
    return {"status": "Verification email sent."}


# ---------------------------------------------------------------- notifications
@account_router.get("/notifications", response_model=list[PortalNotificationOut])
def notifications(user: User = Depends(require_supplier_account), db: Session = Depends(get_db)):
    return (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.read.asc(), Notification.created_at.desc())
        .limit(50)
        .all()
    )


@account_router.post("/notifications/{notification_id}/read", response_model=PortalNotificationOut)
def mark_notification_read(notification_id: UUID, user: User = Depends(require_supplier_account),
                           db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notification_id, Notification.user_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.read = True
    db.commit()
    db.refresh(n)
    return n


@account_router.post("/notifications/read-all")
def mark_all_notifications_read(user: User = Depends(require_supplier_account), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False)).update(
        {Notification.read: True})
    db.commit()
    return {"status": "ok"}


# ---------------------------------------------------------------- tenders
def _published_tender(db: Session, tender_id: UUID) -> Tender:
    t = db.query(Tender).filter(Tender.id == tender_id, Tender.published_to_portal.is_(True)).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tender not found")
    return t


def _summary(db: Session, t: Tender, supplier_id) -> PortalTenderSummary:
    item_count = db.query(func.count(TenderItem.id)).filter(TenderItem.tender_id == t.id).scalar()
    my_offers = (
        db.query(func.count(SupplierOffer.id))
        .join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id)
        .filter(TenderItem.tender_id == t.id, SupplierOffer.supplier_id == supplier_id)
        .scalar()
    )
    return PortalTenderSummary(
        id=t.id, title=svc.tender_title(t), intro=t.portal_intro, deadline=t.portal_deadline,
        is_open=svc.tender_is_open(t), item_count=item_count, my_offer_count=my_offers,
    )


@router.get("/tenders", response_model=list[PortalTenderSummary])
def list_tenders(user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    tenders = db.query(Tender).filter(Tender.published_to_portal.is_(True)).all()
    rows = [_summary(db, t, user.supplier_id) for t in tenders]
    # Open tenders first, nearest deadline first.
    rows.sort(key=lambda r: (not r.is_open, r.deadline is None, r.deadline or utcnow()))
    return rows


@router.get("/tenders/{tender_id}", response_model=PortalTenderDetail)
def tender_detail(tender_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    t = _published_tender(db, tender_id)
    base = _summary(db, t, user.supplier_id)
    rows = (
        db.query(TenderItem, Item)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .filter(TenderItem.tender_id == t.id)
        .order_by(TenderItem.item_number.asc().nullslast())
        .all()
    )
    mine: dict = {}
    for o in (
        db.query(SupplierOffer)
        .join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id)
        .filter(TenderItem.tender_id == t.id, SupplierOffer.supplier_id == user.supplier_id)
        .order_by(SupplierOffer.created_at)
    ):
        mine.setdefault(o.tender_item_id, []).append(
            MyOfferBrief(id=o.id, status=o.status, unit_price=svc.f(o.unit_price),
                         currency=o.currency, manufacturer_name=o.manufacturer_name)
        )
    items = [
        PortalItem(
            id=ti.id, item_number=ti.item_number, name=svc.item_name(ti, item),
            specification=ti.specification or ti.raw_item_name, quantity=svc.f(ti.quantity),
            unit=ti.unit, my_offers=mine.get(ti.id, []),
        )
        for ti, item in rows
    ]
    references = [svc.reference_out(r) for r in svc.tender_references(db, t.id)]
    return PortalTenderDetail(**base.model_dump(), items=items, references=references)


# ---------------------------------------------------------------- offers
def _own_offer(db: Session, user: User, offer_id: UUID):
    """(offer, tender item, item, tender) or 404 if it isn't this supplier's."""
    row = (
        db.query(SupplierOffer, TenderItem, Item, Tender)
        .join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .join(Tender, Tender.id == TenderItem.tender_id)
        .filter(SupplierOffer.id == offer_id, SupplierOffer.supplier_id == user.supplier_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Offer not found")
    return row


def _offer_out(db: Session, o: SupplierOffer, ti: TenderItem, item, t: Tender, detail: bool = False):
    docs = svc.current_documents(db, o.id)
    base = dict(
        id=o.id, status=o.status, tender_id=t.id, tender_title=svc.tender_title(t),
        tender_item_id=ti.id, item_number=ti.item_number, item_name=svc.item_name(ti, item),
        quantity=svc.f(ti.quantity), unit=ti.unit, submitted_at=o.submitted_at,
        decided_at=o.decided_at, decision_note=o.decision_note, created_at=o.created_at,
        updated_at=o.updated_at, can_edit=svc.can_supplier_edit(o, t),
        missing_documents=svc.missing_stage1(docs),
        manufacturer_name=o.manufacturer_name, manufacturer_country=o.manufacturer_country,
        unit_price=svc.f(o.unit_price), tt_unit_price=svc.f(o.tt_unit_price), currency=o.currency,
        price_unit=o.price_unit, lead_time=o.lead_time, validity_date=o.validity_date,
        remarks=o.remarks, supplied_before=o.supplied_before,
    )
    if not detail:
        return OfferOut(**base)
    all_reqs = svc.requirements(db, t.id)
    reqs = svc.applicable(all_reqs, o, _offer_supplier(db, o), t) if o.status in STAGE2_STATUSES else []
    labels = {r.id: r.label for r in all_reqs}
    return OfferDetail(
        **base,
        specification=ti.specification or ti.raw_item_name,
        deadline=t.portal_deadline,
        documents=[svc.doc_out(d, labels) for d in docs],
        messages=svc.messages_out(db, o.id, supplier_view=True),
        requirements=svc.stage2_status(reqs, docs, o),
        stage2_missing=svc.stage2_missing(reqs, docs, o),
        can_upload_documents=o.status == "accepted",
        saq_required=o.saq_required,
        asks_supplied_before=svc.is_spmc(t),
        samples=[svc.reference_out(r) for r in svc.samples_for(db, reqs)] if reqs else [],
    )


def _offer_supplier(db: Session, o: SupplierOffer) -> Supplier:
    return db.query(Supplier).filter(Supplier.id == o.supplier_id).first()


def _applicable_requirement(db: Session, o: SupplierOffer, t: Tender, requirement_id: UUID) -> DocumentRequirement:
    reqs = svc.applicable(svc.requirements(db, t.id), o, _offer_supplier(db, o), t)
    req = next((r for r in reqs if r.id == requirement_id), None)
    if not req:
        raise HTTPException(status_code=404, detail="Document requirement not found")
    return req


def _require_editable(o: SupplierOffer, t: Tender) -> None:
    if not svc.can_supplier_edit(o, t):
        raise HTTPException(status_code=409, detail="This offer can no longer be changed")


@router.get("/offers", response_model=list[OfferOut])
def my_offers(user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    rows = (
        db.query(SupplierOffer, TenderItem, Item, Tender)
        .join(TenderItem, TenderItem.id == SupplierOffer.tender_item_id)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .join(Tender, Tender.id == TenderItem.tender_id)
        .filter(SupplierOffer.supplier_id == user.supplier_id, Tender.published_to_portal.is_(True))
        .order_by(SupplierOffer.updated_at.desc())
        .all()
    )
    return [_offer_out(db, *r) for r in rows]


@router.post("/items/{tender_item_id}/offers", response_model=OfferDetail, status_code=201)
def create_offer(tender_item_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    row = (
        db.query(TenderItem, Item, Tender)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .join(Tender, Tender.id == TenderItem.tender_id)
        .filter(TenderItem.id == tender_item_id, Tender.published_to_portal.is_(True))
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Item not found")
    ti, item, t = row
    if not svc.tender_is_open(t):
        raise HTTPException(status_code=409, detail="The deadline for this tender has passed")
    # Fixed quotation terms: USD per kg, L/C at sight, CIF Colombo, Sri Lanka.
    o = SupplierOffer(tender_item_id=ti.id, supplier_id=user.supplier_id, created_by=user.id,
                      status="draft", currency="USD", price_unit="kg")
    db.add(o)
    db.commit()
    db.refresh(o)
    return _offer_out(db, o, ti, item, t, detail=True)


@router.get("/offers/{offer_id}", response_model=OfferDetail)
def get_offer(offer_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    return _offer_out(db, *_own_offer(db, user, offer_id), detail=True)


@router.patch("/offers/{offer_id}", response_model=OfferDetail)
def update_offer(offer_id: UUID, body: OfferFields, user: User = Depends(require_supplier),
                 db: Session = Depends(get_db)):
    o, ti, item, t = _own_offer(db, user, offer_id)
    _require_editable(o, t)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(o, k, v)
    db.commit()
    db.refresh(o)
    return _offer_out(db, o, ti, item, t, detail=True)


@router.delete("/offers/{offer_id}", status_code=204)
def delete_offer(offer_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    o, *_ = _own_offer(db, user, offer_id)
    if o.status != "draft":
        raise HTTPException(status_code=409, detail="Only draft offers can be deleted")
    keys = [d.storage_key for d in db.query(OfferDocument).filter(OfferDocument.offer_id == o.id)]
    db.delete(o)
    db.commit()
    for k in keys:
        storage.delete(k)


@router.post("/offers/{offer_id}/submit", response_model=OfferDetail)
def submit_offer(offer_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    o, ti, item, t = _own_offer(db, user, offer_id)
    _require_editable(o, t)
    problems = svc.missing_fields(o, t) + [
        f"{svc.DOC_TYPES[d]} document" for d in svc.missing_stage1(svc.current_documents(db, o.id))
    ]
    if problems:
        raise HTTPException(status_code=422, detail="Please add: " + ", ".join(problems))
    resubmission = o.status == "changes_requested"
    o.status = "submitted"
    o.submitted_at = utcnow()
    svc.add_message(db, o, user, "system",
                    "Offer resubmitted with changes." if resubmission else "Offer submitted.", kind="status")
    svc.notify_staff_about_offer(db, o, "offer resubmitted by" if resubmission else "new offer from")
    db.commit()
    db.refresh(o)
    portal_emails.notify_staff_offer_submitted(db, o, _supplier(db, user).name)
    return _offer_out(db, o, ti, item, t, detail=True)


# ---------------------------------------------------------------- documents
@router.post("/offers/{offer_id}/documents", response_model=OfferDetail, status_code=201)
async def upload_document(
    offer_id: UUID,
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    user: User = Depends(require_supplier),
    db: Session = Depends(get_db),
):
    o, ti, item, t = _own_offer(db, user, offer_id)
    _require_editable(o, t)
    if doc_type not in STAGE1_UPLOADABLE:
        raise HTTPException(status_code=400, detail="Unknown document type")
    stored = await storage.save_upload(file, f"portal/{t.id}/{ti.id}/{o.supplier_id}")
    version = 1
    if doc_type != "OTHER":  # COA / quotation: a new upload replaces the current one
        prev = (
            db.query(OfferDocument)
            .filter(OfferDocument.offer_id == o.id, OfferDocument.doc_type == doc_type,
                    OfferDocument.is_current.is_(True))
            .all()
        )
        for p in prev:
            p.is_current = False
            version = max(version, p.version + 1)
    db.add(OfferDocument(
        offer_id=o.id, doc_type=doc_type, stage=1, storage_key=stored.key,
        original_name=stored.original_name, content_type=stored.content_type,
        size_bytes=stored.size, sha256=stored.sha256, version=version, uploaded_by=user.id,
    ))
    db.commit()
    db.refresh(o)
    return _offer_out(db, o, ti, item, t, detail=True)


@router.post("/offers/{offer_id}/requirements/{requirement_id}/document", response_model=OfferDetail,
             status_code=201)
async def upload_stage2_document(
    offer_id: UUID,
    requirement_id: UUID,
    file: UploadFile = File(...),
    user: User = Depends(require_supplier),
    db: Session = Depends(get_db),
):
    """Stage 2: upload (or replace) the file for one required document."""
    o, ti, item, t = _own_offer(db, user, offer_id)
    req = _applicable_requirement(db, o, t, requirement_id)
    current = (
        db.query(OfferDocument)
        .filter(OfferDocument.offer_id == o.id, OfferDocument.requirement_id == req.id,
                OfferDocument.is_current.is_(True))
        .first()
    )
    if not svc.can_upload_stage2(o, current):
        raise HTTPException(status_code=409, detail="This document can't be changed right now")
    stored = await storage.save_upload(file, f"portal/{t.id}/{ti.id}/{o.supplier_id}")
    version = 1
    if current:
        current.is_current = False
        version = current.version + 1
    db.add(OfferDocument(
        offer_id=o.id, doc_type=req.doc_type, stage=2, requirement_id=req.id, storage_key=stored.key,
        original_name=stored.original_name, content_type=stored.content_type,
        size_bytes=stored.size, sha256=stored.sha256, version=version, uploaded_by=user.id,
    ))
    # Uploaded separately, so no longer "inside the SAQ".
    o.saq_covered = [x for x in (o.saq_covered or []) if x != str(req.id)]
    db.commit()
    db.refresh(o)
    return _offer_out(db, o, ti, item, t, detail=True)


@router.post("/offers/{offer_id}/requirements/{requirement_id}/included-in-saq", response_model=OfferDetail)
def set_included_in_saq(offer_id: UUID, requirement_id: UUID, body: IncludedInSaq,
                        user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    """Stage 2: say a SAQ-part document is inside the SAQ file rather than separate."""
    o, ti, item, t = _own_offer(db, user, offer_id)
    req = _applicable_requirement(db, o, t, requirement_id)
    if not req.saq_part:
        raise HTTPException(status_code=400, detail="This document is not part of the SAQ")
    if o.status != "accepted":
        raise HTTPException(status_code=409, detail="Documents can't be changed right now")
    covered = [x for x in (o.saq_covered or []) if x != str(req.id)]
    if body.included:
        covered.append(str(req.id))
    o.saq_covered = covered
    db.commit()
    db.refresh(o)
    return _offer_out(db, o, ti, item, t, detail=True)


@router.post("/offers/{offer_id}/submit-documents", response_model=OfferDetail)
def submit_documents(offer_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    o, ti, item, t = _own_offer(db, user, offer_id)
    if o.status != "accepted":
        raise HTTPException(status_code=409, detail="Documents can only be submitted for an accepted offer")
    reqs = svc.applicable(svc.requirements(db, t.id), o, _offer_supplier(db, o), t)
    missing = svc.stage2_missing(reqs, svc.current_documents(db, o.id), o)
    if missing:
        raise HTTPException(status_code=422, detail="Please upload: " + ", ".join(missing))
    o.status = "documents_submitted"
    svc.add_message(db, o, user, "system", "Supporting documents submitted.", kind="status")
    svc.notify_staff_about_offer(db, o, "documents to review from")
    db.commit()
    db.refresh(o)
    portal_emails.notify_staff_documents_submitted(db, o, _supplier(db, user).name)
    return _offer_out(db, o, ti, item, t, detail=True)


def _own_document(db: Session, user: User, doc_id: UUID) -> tuple[OfferDocument, SupplierOffer]:
    row = (
        db.query(OfferDocument, SupplierOffer)
        .join(SupplierOffer, SupplierOffer.id == OfferDocument.offer_id)
        .filter(OfferDocument.id == doc_id, SupplierOffer.supplier_id == user.supplier_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Document not found")
    return row


@router.delete("/offers/{offer_id}/documents/{doc_id}", response_model=OfferDetail)
def delete_document(offer_id: UUID, doc_id: UUID, user: User = Depends(require_supplier),
                    db: Session = Depends(get_db)):
    o, ti, item, t = _own_offer(db, user, offer_id)
    doc, _ = _own_document(db, user, doc_id)
    if doc.offer_id != o.id:
        raise HTTPException(status_code=404, detail="Document not found")
    # Once USECTA has seen an offer, its files are kept for the record; the
    # supplier replaces them with a new version instead.
    if o.status != "draft":
        raise HTTPException(status_code=409, detail="Submitted documents can be replaced, not deleted")
    key = doc.storage_key
    db.delete(doc)
    db.commit()
    storage.delete(key)
    db.refresh(o)
    return _offer_out(db, o, ti, item, t, detail=True)


@router.get("/documents/{doc_id}/file")
def download_document(doc_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    doc, _ = _own_document(db, user, doc_id)
    return FileResponse(storage.open_path(doc.storage_key), media_type=doc.content_type,
                        filename=doc.original_name or f"{doc.doc_type}")


# ---------------------------------------------------------------- reference files
@router.get("/references/{ref_id}/file")
def download_reference(ref_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    """A tender's reference document (tender published), or a sample document
    (once the supplier has an accepted offer: samples come after acceptance)."""
    r = db.query(ReferenceDocument).filter(ReferenceDocument.id == ref_id).first()
    if r and r.kind == "tender":
        allowed = db.query(Tender.id).filter(Tender.id == r.tender_id, Tender.published_to_portal.is_(True)).first()
    elif r and r.kind == "sample":
        allowed = (
            db.query(SupplierOffer.id)
            .filter(SupplierOffer.supplier_id == user.supplier_id, SupplierOffer.status.in_(STAGE2_STATUSES))
            .first()
        )
    else:
        allowed = None
    if not allowed:
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(storage.open_path(r.storage_key), media_type=r.content_type,
                        filename=r.original_name or r.title)


@router.get("/offers/{offer_id}/samples.zip")
def download_samples(offer_id: UUID, user: User = Depends(require_supplier), db: Session = Depends(get_db)):
    """Every sample document for an accepted offer's document list, in one zip."""
    o, ti, item, t = _own_offer(db, user, offer_id)
    if o.status not in STAGE2_STATUSES:
        raise HTTPException(status_code=409, detail="Sample documents are available once the offer is accepted")
    reqs = svc.applicable(svc.requirements(db, t.id), o, _offer_supplier(db, o), t)
    entries = [
        (f"{safe_name(r.title)}{os.path.splitext(r.original_name or r.storage_key)[1]}", r.storage_key)
        for r in svc.samples_for(db, reqs)
    ]
    return zip_response(entries, f"USECTA sample documents - item {ti.item_number or ''}.zip")


# ---------------------------------------------------------------- messages
@router.post("/offers/{offer_id}/messages", response_model=OfferDetail, status_code=201)
def post_message(offer_id: UUID, body: MessageCreate, user: User = Depends(require_supplier),
                 db: Session = Depends(get_db)):
    o, ti, item, t = _own_offer(db, user, offer_id)
    if o.status == "draft":
        raise HTTPException(status_code=409, detail="Submit the offer before sending messages")
    svc.add_message(db, o, user, "supplier", body.body)
    svc.notify_staff_about_offer(db, o, "message from", body.body[:300])
    db.commit()
    portal_emails.send_offer_message_email(db, o, body.body)
    return _offer_out(db, o, ti, item, t, detail=True)

