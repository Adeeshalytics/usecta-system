"""Buyer portal API: a buyer's own requests only (guard applied in app.main).
Nothing about suppliers, tenders or USECTA's price history is exposed here."""
import os
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core import ratelimit
from app.core.timeutil import utcnow
from app.database import get_db
from app.deps import require_buyer
from app.models.buyer import Buyer, BuyerFile, BuyerRequest, BuyerRequestItem
from app.models.user import Notification, User
from app.schemas.portal import PortalNotificationOut
from app.schemas.buyer import (
    BuyerMe,
    BuyerProfile,
    BuyerProfileUpdate,
    ParsedList,
    RequestCreate,
    RequestDetail,
    RequestSummary,
)
from app.services import buyers as svc
from app.services import item_import
from app.services import offers as offers_svc
from app.services import portal_emails, storage
from app.services.fuzzy_matcher import find_best_item_match
from app.services.zips import safe_name, zip_response

router = APIRouter(prefix="/api/buyer", tags=["buyer"])


def _buyer(db: Session, user: User) -> Buyer:
    return db.query(Buyer).filter(Buyer.id == user.buyer_id).first()


@router.get("/me", response_model=BuyerMe)
def me(user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    return BuyerMe(user_id=user.id, name=user.name, email=user.email,
                   buyer=BuyerProfile.model_validate(_buyer(db, user)))


@router.patch("/profile", response_model=BuyerProfile)
def update_profile(body: BuyerProfileUpdate, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    b = _buyer(db, user)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(b, k, v.strip() if isinstance(v, str) else v)
    db.commit()
    db.refresh(b)
    return b


@router.post("/parse-items", response_model=ParsedList,
             dependencies=[Depends(ratelimit.limit("buyer-parse", 60, 3600))])
async def parse_items(file: UploadFile = File(...)):
    """Read an item list (Excel, CSV, Word or PDF) into request lines. Saves nothing."""
    return item_import.buyer_items(file.filename or "", await file.read())


@router.get("/notifications", response_model=list[PortalNotificationOut])
def notifications(user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    return (
        db.query(Notification).filter(Notification.user_id == user.id)
        .order_by(Notification.read.asc(), Notification.created_at.desc()).limit(50).all()
    )


@router.post("/notifications/{notification_id}/read", response_model=PortalNotificationOut)
def mark_notification_read(notification_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notification_id, Notification.user_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.read = True
    db.commit()
    db.refresh(n)
    return n


@router.post("/notifications/read-all")
def mark_all_notifications_read(user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.user_id == user.id, Notification.read.is_(False)).update(
        {Notification.read: True})
    db.commit()
    return {"status": "ok"}


@router.get("/requests", response_model=list[RequestSummary])
def my_requests(user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    rows = (
        db.query(BuyerRequest).filter(BuyerRequest.buyer_id == user.buyer_id)
        .order_by(BuyerRequest.created_at.desc()).all()
    )
    return [svc.buyer_summary(db, r) for r in rows]


@router.post("/requests", response_model=RequestDetail, status_code=201,
             dependencies=[Depends(ratelimit.limit("buyer-request", 30, 3600))])
def create_request(body: RequestCreate, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    r = BuyerRequest(
        buyer_id=user.buyer_id, created_by=user.id, status="new",
        payment_terms=body.payment_terms,
        payment_terms_other=(body.payment_terms_other or "").strip() or None if body.payment_terms == "OTHER" else None,
        documents_required=body.documents_required,
        documents_other=(body.documents_other or "").strip() or None if "OTHER" in body.documents_required else None,
        notes=(body.notes or "").strip() or None,
    )
    db.add(r)
    db.flush()
    for n, it in enumerate(body.items, start=1):
        name = it.item_name.strip()
        match = find_best_item_match(name, db, threshold=80)  # USECTA's price reference only
        db.add(BuyerRequestItem(
            request_id=r.id, line_no=n, item_name=name, quantity=it.quantity, unit=it.unit.strip() or "kg",
            target_price=it.target_price, specification=(it.specification or "").strip() or None,
            item_id=match["item_id"] if match else None,
        ))
    db.flush()
    db.refresh(r)
    b = _buyer(db, user)
    ref = svc.reference(r)
    names = ", ".join(i.item_name.strip() for i in body.items[:3]) + ("…" if len(body.items) > 3 else "")
    offers_svc.notify_staff(db, f"New buyer request {ref} from {b.name}", names, f"/buyer-requests/{r.id}",
                            type_="buyer_request")
    db.commit()
    portal_emails.notify_staff_buyer_request(b.name, ref, r.id, names)
    return svc.buyer_detail(db, r)


@router.get("/requests/{request_id}", response_model=RequestDetail)
def get_request(request_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    return svc.buyer_detail(db, svc.own_request(db, user.buyer_id, request_id))


@router.delete("/requests/{request_id}", status_code=204)
def delete_request(request_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    """The buyer deletes one of their requests."""
    r = svc.own_request(db, user.buyer_id, request_id)
    ref, buyer = svc.reference(r), _buyer(db, user)
    svc.delete_request(db, r)
    offers_svc.notify_staff(db, f"Buyer request {ref} deleted by {buyer.name}", None, "/buyer-requests",
                            type_="buyer_request")
    db.commit()


@router.post("/requests/{request_id}/files", response_model=RequestDetail, status_code=201)
async def upload_spec(
    request_id: UUID,
    file: UploadFile = File(...),
    request_item_id: UUID | None = Form(default=None),
    user: User = Depends(require_buyer),
    db: Session = Depends(get_db),
):
    """A specification (or any file) the buyer attaches, for the whole request or one item."""
    r = svc.own_request(db, user.buyer_id, request_id)
    if r.status != "new":
        raise HTTPException(status_code=409, detail="Files can only be added before USECTA has quoted")
    if request_item_id and not db.query(BuyerRequestItem).filter(
            BuyerRequestItem.id == request_item_id, BuyerRequestItem.request_id == r.id).first():
        raise HTTPException(status_code=404, detail="Item not found")
    stored = await storage.save_upload(file, f"buyer/{r.id}", allow_word=True)
    db.add(BuyerFile(request_id=r.id, request_item_id=request_item_id, kind="spec", storage_key=stored.key,
                     original_name=stored.original_name, content_type=stored.content_type,
                     size_bytes=stored.size, uploaded_by=user.id))
    db.commit()
    return svc.buyer_detail(db, r)


@router.delete("/requests/{request_id}/files/{file_id}", response_model=RequestDetail)
def delete_spec(request_id: UUID, file_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    r = svc.own_request(db, user.buyer_id, request_id)
    f = db.query(BuyerFile).filter(BuyerFile.id == file_id, BuyerFile.request_id == r.id,
                                   BuyerFile.kind == "spec").first()
    if not f:
        raise HTTPException(status_code=404, detail="File not found")
    if r.status != "new":
        raise HTTPException(status_code=409, detail="Files can only be removed before USECTA has quoted")
    key = f.storage_key
    db.delete(f)
    db.commit()
    storage.delete(key)
    return svc.buyer_detail(db, r)


def _visible_file(db: Session, user: User, file_id: UUID) -> BuyerFile:
    row = (
        db.query(BuyerFile, BuyerRequest).join(BuyerRequest, BuyerRequest.id == BuyerFile.request_id)
        .filter(BuyerFile.id == file_id, BuyerRequest.buyer_id == user.buyer_id).first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    f, r = row
    if f.kind == "document" and not (r.status in svc.QUOTE_VISIBLE and r.quoted_at):
        raise HTTPException(status_code=404, detail="File not found")  # not sent yet
    return f


@router.get("/files/{file_id}")
def download_file(file_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    f = _visible_file(db, user, file_id)
    return FileResponse(storage.open_path(f.storage_key), media_type=f.content_type,
                        filename=f.original_name or "document")


@router.get("/requests/{request_id}/documents.zip")
def download_documents(request_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    """All of USECTA's documents for a quoted request, in one zip."""
    r = svc.own_request(db, user.buyer_id, request_id)
    if not (r.status in svc.QUOTE_VISIBLE and r.quoted_at):
        raise HTTPException(status_code=404, detail="No documents yet")
    entries = [
        (f"{safe_name(f.original_name or f.doc_type or 'document')}"
         f"{'' if os.path.splitext(f.original_name or '')[1] else os.path.splitext(f.storage_key)[1]}", f.storage_key)
        for f in svc.files(db, r, "document")
    ]
    return zip_response(entries, f"USECTA documents {svc.reference(r)}.zip")


@router.post("/requests/{request_id}/accept", response_model=RequestDetail)
def accept_quote(request_id: UUID, user: User = Depends(require_buyer), db: Session = Depends(get_db)):
    r = svc.own_request(db, user.buyer_id, request_id)
    if r.status != "quoted":
        raise HTTPException(status_code=409, detail="There is no quote to accept")
    r.status, r.accepted_at = "accepted", utcnow()
    offers_svc.notify_staff(db, f"Quote accepted: {svc.reference(r)} by {_buyer(db, user).name}", None,
                            f"/buyer-requests/{r.id}", type_="buyer_request")
    db.commit()
    return svc.buyer_detail(db, r)
