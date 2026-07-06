from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.tender import Tender
from app.services import export_service

router = APIRouter(
    prefix="/api/tenders",
    tags=["exports"],
    dependencies=[Depends(get_current_user)],
)

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _get_tender(tender_id: UUID, db: Session) -> Tender:
    t = db.query(Tender).filter(Tender.id == tender_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tender not found")
    return t


def _safe(ref: str) -> str:
    return ref.replace("/", "-").replace("\\", "-")


def _stream(buf, filename: str) -> StreamingResponse:
    return StreamingResponse(
        buf,
        media_type=XLSX,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{tender_id}/exports/bid-schedule.xlsx")
def export_bid_schedule(tender_id: UUID, db: Session = Depends(get_db)):
    t = _get_tender(tender_id, db)
    return _stream(export_service.bid_schedule(db, t), f"bid-schedule_{_safe(t.reference)}.xlsx")


@router.get("/{tender_id}/exports/bond-register.xlsx")
def export_bond_register(tender_id: UUID, db: Session = Depends(get_db)):
    t = _get_tender(tender_id, db)
    return _stream(export_service.bond_register(db, t), f"bond-register_{_safe(t.reference)}.xlsx")


@router.get("/{tender_id}/exports/compliance-checklist.xlsx")
def export_compliance(tender_id: UUID, db: Session = Depends(get_db)):
    t = _get_tender(tender_id, db)
    return _stream(
        export_service.compliance_checklist(db, t),
        f"compliance_{_safe(t.reference)}.xlsx",
    )
