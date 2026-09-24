import os
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.price import ItemDocument, TenderItem
from app.models.tender import Tender
from app.services import storage
from app.schemas.document import (
    DOCUMENT_STATUSES,
    DOCUMENT_TYPES,
    BulkStatusUpdate,
    DocumentGrid,
    DocumentGridItem,
    DocumentOut,
    DocumentStatusUpdate,
    DocumentUpsert,
)

router = APIRouter(tags=["documents"], dependencies=[Depends(get_current_user)])


def _apply_status_timestamps(doc: ItemDocument, status: str) -> None:
    if status == "requested" and not doc.requested_at:
        doc.requested_at = datetime.utcnow()
    if status in ("received", "verified") and not doc.received_at:
        doc.received_at = datetime.utcnow()


@router.get("/api/tenders/{tender_id}/documents", response_model=DocumentGrid)
def document_grid(tender_id: UUID, db: Session = Depends(get_db)):
    if not db.query(Tender).filter(Tender.id == tender_id).first():
        raise HTTPException(status_code=404, detail="Tender not found")

    items = (
        db.query(TenderItem)
        .filter(TenderItem.tender_id == tender_id)
        .order_by(TenderItem.item_number.nullslast(), TenderItem.created_at)
        .all()
    )
    item_ids = [i.id for i in items]
    docs = (
        db.query(ItemDocument)
        .filter(ItemDocument.tender_item_id.in_(item_ids))
        .all()
        if item_ids
        else []
    )

    total_cells = len(items) * len(DOCUMENT_TYPES)
    complete = sum(1 for d in docs if d.status in ("received", "verified"))

    return DocumentGrid(
        document_types=DOCUMENT_TYPES,
        items=[
            DocumentGridItem(
                tender_item_id=i.id,
                item_name=i.raw_item_name or "",
                item_number=i.item_number,
            )
            for i in items
        ],
        documents=[DocumentOut.model_validate(d) for d in docs],
        progress={"complete": complete, "total": total_cells},
    )


@router.post("/api/documents/upsert", response_model=DocumentOut)
def upsert_document(body: DocumentUpsert, db: Session = Depends(get_db)):
    if body.document_type not in DOCUMENT_TYPES:
        raise HTTPException(status_code=400, detail="Unknown document type")
    if body.status and body.status not in DOCUMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status")

    doc = (
        db.query(ItemDocument)
        .filter(
            ItemDocument.tender_item_id == body.tender_item_id,
            ItemDocument.document_type == body.document_type,
        )
        .first()
    )
    if not doc:
        doc = ItemDocument(
            tender_item_id=body.tender_item_id,
            document_type=body.document_type,
            status=body.status or "not_requested",
        )
        db.add(doc)
    if body.status:
        doc.status = body.status
        _apply_status_timestamps(doc, body.status)
    if body.trader_id is not None:
        doc.trader_id = body.trader_id
    if body.expiry_date is not None:
        doc.expiry_date = body.expiry_date
    if body.notes is not None:
        doc.notes = body.notes
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/api/documents/{doc_id}/file")
def download_file(doc_id: UUID, db: Session = Depends(get_db)):
    doc = db.query(ItemDocument).filter(ItemDocument.id == doc_id).first()
    if not doc or not doc.file_path:
        raise HTTPException(status_code=404, detail="No file uploaded")
    ext = os.path.splitext(doc.file_path)[1]
    return FileResponse(
        storage.open_path(doc.file_path),
        filename=f"{doc.document_type or 'document'}{ext}",
    )


@router.patch("/api/documents/{doc_id}/status", response_model=DocumentOut)
def update_status(
    doc_id: UUID, body: DocumentStatusUpdate, db: Session = Depends(get_db)
):
    if body.status not in DOCUMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status")
    doc = db.query(ItemDocument).filter(ItemDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    doc.status = body.status
    _apply_status_timestamps(doc, body.status)
    if body.expiry_date is not None:
        doc.expiry_date = body.expiry_date
    db.commit()
    db.refresh(doc)
    return doc


@router.post(
    "/api/tenders/{tender_id}/documents/bulk", response_model=list[DocumentOut]
)
def bulk_status(
    tender_id: UUID, body: BulkStatusUpdate, db: Session = Depends(get_db)
):
    if body.document_type not in DOCUMENT_TYPES:
        raise HTTPException(status_code=400, detail="Unknown document type")
    if body.status not in DOCUMENT_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status")

    item_q = db.query(TenderItem.id).filter(TenderItem.tender_id == tender_id)
    if body.tender_item_ids:
        item_q = item_q.filter(TenderItem.id.in_(body.tender_item_ids))
    target_ids = [row[0] for row in item_q.all()]

    out: list[ItemDocument] = []
    for tid in target_ids:
        doc = (
            db.query(ItemDocument)
            .filter(
                ItemDocument.tender_item_id == tid,
                ItemDocument.document_type == body.document_type,
            )
            .first()
        )
        if not doc:
            doc = ItemDocument(
                tender_item_id=tid, document_type=body.document_type
            )
            db.add(doc)
        doc.status = body.status
        _apply_status_timestamps(doc, body.status)
        out.append(doc)
    db.commit()
    for d in out:
        db.refresh(d)
    return [DocumentOut.model_validate(d) for d in out]


@router.post("/api/documents/{doc_id}/upload", response_model=DocumentOut)
async def upload_file(
    doc_id: UUID, file: UploadFile = File(...), db: Session = Depends(get_db)
):
    doc = db.query(ItemDocument).filter(ItemDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    stored = await storage.save_upload(file, "documents")
    if doc.file_path:
        storage.delete(doc.file_path)
    doc.file_path = stored.key
    if doc.status in ("not_requested", "requested"):
        doc.status = "received"
        _apply_status_timestamps(doc, "received")
    db.commit()
    db.refresh(doc)
    return doc
