"""USECTA staff side of the buyer portal: see buyer requests, quote, send the
documents asked for. Staff-only (guard applied in app.main)."""
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.database import get_db
from app.deps import require_admin, require_staff
from app.models.buyer import BUYER_DOC_TYPES, Buyer, BuyerFile, BuyerRequest, BuyerRequestItem
from app.models.user import User
from app.schemas.buyer import (
    BuyerStatusUpdate,
    BuyerSummary,
    QuoteUpdate,
    StaffRequestDetail,
    StaffRequestRow,
)
from app.services import buyers as svc
from app.services import portal_emails, storage

router = APIRouter(prefix="/api/buyer-admin", tags=["buyer-admin"])


def _request(db: Session, request_id: UUID) -> BuyerRequest:
    r = db.query(BuyerRequest).filter(BuyerRequest.id == request_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Request not found")
    return r


@router.get("/summary", response_model=BuyerSummary)
def summary(db: Session = Depends(get_db)):
    return BuyerSummary(counts=dict(
        db.query(BuyerRequest.status, func.count(BuyerRequest.id)).group_by(BuyerRequest.status).all()))


@router.get("/requests", response_model=list[StaffRequestRow])
def list_requests(status: str | None = Query(default=None), db: Session = Depends(get_db)):
    q = db.query(BuyerRequest, Buyer).join(Buyer, Buyer.id == BuyerRequest.buyer_id)
    if status:
        q = q.filter(BuyerRequest.status == status)
    return [svc.staff_row(db, r, b) for r, b in q.order_by(BuyerRequest.created_at.desc()).all()]


@router.get("/requests/{request_id}", response_model=StaffRequestDetail)
def get_request(request_id: UUID, db: Session = Depends(get_db)):
    return svc.staff_detail(db, _request(db, request_id))


@router.patch("/requests/{request_id}/quote", response_model=StaffRequestDetail)
def save_quote(request_id: UUID, body: QuoteUpdate, db: Session = Depends(get_db)):
    """Save USECTA's prices (USD per unit), lead times and notes. The buyer only
    sees them after "Send quote"."""
    r = _request(db, request_id)
    if r.status == "closed":
        raise HTTPException(status_code=409, detail="This request is closed")
    its = {i.id: i for i in svc.items(db, r)}
    for q in body.items:
        it = its.get(q.id)
        if not it:
            raise HTTPException(status_code=404, detail="Item not found")
        it.our_price = q.our_price
        it.lead_time = (q.lead_time or "").strip() or None
        it.quote_note = (q.quote_note or "").strip() or None
    data = body.model_dump(exclude_unset=True)
    if "quote_valid_until" in data:
        r.quote_valid_until = body.quote_valid_until
    if "quote_notes" in data:
        r.quote_notes = (body.quote_notes or "").strip() or None
    db.commit()
    return svc.staff_detail(db, r)


@router.post("/requests/{request_id}/documents", response_model=StaffRequestDetail, status_code=201)
async def upload_document(
    request_id: UUID,
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    staff: User = Depends(require_staff),
    db: Session = Depends(get_db),
):
    r = _request(db, request_id)
    if doc_type not in BUYER_DOC_TYPES:
        raise HTTPException(status_code=400, detail="Unknown document type")
    stored = await storage.save_upload(file, f"buyer/{r.id}", allow_word=True)
    db.add(BuyerFile(request_id=r.id, kind="document", doc_type=doc_type, storage_key=stored.key,
                     original_name=stored.original_name, content_type=stored.content_type,
                     size_bytes=stored.size, uploaded_by=staff.id))
    db.commit()
    return svc.staff_detail(db, r)


@router.delete("/files/{file_id}", response_model=StaffRequestDetail)
def delete_document(file_id: UUID, db: Session = Depends(get_db)):
    f = db.query(BuyerFile).filter(BuyerFile.id == file_id, BuyerFile.kind == "document").first()
    if not f:
        raise HTTPException(status_code=404, detail="File not found")
    r = _request(db, f.request_id)
    key = f.storage_key
    db.delete(f)
    db.commit()
    storage.delete(key)
    return svc.staff_detail(db, r)


@router.get("/files/{file_id}")
def download_file(file_id: UUID, db: Session = Depends(get_db)):
    f = db.query(BuyerFile).filter(BuyerFile.id == file_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(storage.open_path(f.storage_key), media_type=f.content_type,
                        filename=f.original_name or "document")


@router.post("/requests/{request_id}/send", response_model=StaffRequestDetail)
def send_quote(request_id: UUID, db: Session = Depends(get_db)):
    """Show the quote and documents to the buyer and email them."""
    r = _request(db, request_id)
    if r.status not in ("new", "quoted"):
        raise HTTPException(status_code=409, detail=f"This request is {r.status}")
    if not db.query(BuyerRequestItem).filter(BuyerRequestItem.request_id == r.id,
                                             BuyerRequestItem.our_price.isnot(None)).first():
        raise HTTPException(status_code=422, detail="Enter a price for at least one item first")
    updated = r.status == "quoted"
    r.status, r.quoted_at = "quoted", utcnow()
    ref = svc.reference(r)
    svc.notify_buyer(db, r.buyer_id, f"{'Updated quote' if updated else 'Your quote is ready'}: {ref}",
                     "USECTA's price and your documents are ready to view.", f"/buyer/requests/{r.id}")
    db.commit()
    portal_emails.send_buyer_quote_email(db, r, ref)
    return svc.staff_detail(db, r)


@router.post("/requests/{request_id}/source", response_model=StaffRequestDetail, status_code=201)
def source_from_suppliers(request_id: UUID, db: Session = Depends(get_db)):
    """Create a private tender from this request's items for the supplier portal."""
    r = _request(db, request_id)
    if r.tender_id:
        raise HTTPException(status_code=409, detail="This request already has a supplier tender")
    if r.status == "closed":
        raise HTTPException(status_code=409, detail="This request is closed")
    svc.source_from_suppliers(db, r)
    db.commit()
    return svc.staff_detail(db, r)


@router.delete("/requests/{request_id}", status_code=204)
def delete_request(request_id: UUID, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Permanently delete a buyer request (admins only). The buyer is told."""
    r = _request(db, request_id)
    buyer_id, ref = r.buyer_id, svc.reference(r)
    svc.delete_request(db, r)
    svc.notify_buyer(db, buyer_id, f"Request {ref} was removed by USECTA",
                     "Contact us if you still need these items.")
    db.commit()


@router.post("/requests/{request_id}/close", response_model=StaffRequestDetail)
def close_request(request_id: UUID, db: Session = Depends(get_db)):
    r = _request(db, request_id)
    r.status, r.closed_at = "closed", utcnow()
    svc.notify_buyer(db, r.buyer_id, f"Request {svc.reference(r)} was closed by USECTA", None,
                     f"/buyer/requests/{r.id}")
    db.commit()
    return svc.staff_detail(db, r)


@router.post("/requests/{request_id}/reopen", response_model=StaffRequestDetail)
def reopen_request(request_id: UUID, db: Session = Depends(get_db)):
    r = _request(db, request_id)
    if r.status != "closed":
        raise HTTPException(status_code=409, detail="Only closed requests can be reopened")
    r.status = "accepted" if r.accepted_at else "quoted" if r.quoted_at else "new"
    r.closed_at = None
    svc.notify_buyer(db, r.buyer_id, f"Request {svc.reference(r)} was reopened by USECTA", None,
                     f"/buyer/requests/{r.id}")
    db.commit()
    return svc.staff_detail(db, r)


@router.patch("/buyers/{buyer_id}", response_model=dict[str, str])
def set_buyer_status(buyer_id: UUID, body: BuyerStatusUpdate, db: Session = Depends(get_db)):
    """Block or unblock a buyer company (blocked buyers can't sign in to the portal)."""
    b = db.query(Buyer).filter(Buyer.id == buyer_id).first()
    if not b:
        raise HTTPException(status_code=404, detail="Buyer not found")
    b.status = body.status
    db.commit()
    return {"id": str(b.id), "status": b.status}
