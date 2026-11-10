from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import require_admin
from app.models.trade import TradeImport, TradeSourceRow
from app.services import trade_import

router = APIRouter(prefix="/api/trade-insights", tags=["trade-insights"])


@router.get("")
def list_shipments(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    records = {}
    sources = db.execute(
        select(TradeSourceRow, TradeImport.filename)
        .join(TradeImport, TradeSourceRow.import_digest == TradeImport.digest)
        .order_by(TradeImport.filename, TradeSourceRow.import_digest, TradeSourceRow.row_number)
    )
    for row, filename in sources:
        if row.record_key not in records:
            records[row.record_key] = {"id": row.record_key, **row.fields, "sources": []}
        records[row.record_key]["sources"].append({
            "filename": filename,
            "row": row.row_number,
        })
    return list(records.values())


def _workbooks(files: list[UploadFile]) -> list[trade_import.Workbook]:
    if len(files) > 20:
        raise HTTPException(413, "Choose up to 20 workbooks at a time")
    total_bytes = 0
    workbooks = []
    for file in files:
        content = file.file.read(trade_import.MAX_BYTES + 1)
        total_bytes += len(content)
        if total_bytes > 20 * 1024 * 1024:
            raise HTTPException(413, "The selected workbooks exceed 20 MB in total")
        workbooks.append(trade_import.parse_workbook(file.filename or "", content))
    return workbooks


@router.post("/preview", dependencies=[Depends(require_admin)])
def preview_import(files: list[UploadFile] = File(...), db: Session = Depends(get_db)):
    return trade_import.preview(db, _workbooks(files))


@router.post("/publish", dependencies=[Depends(require_admin)])
def publish_import(files: list[UploadFile] = File(...), db: Session = Depends(get_db)):
    return {"published": trade_import.publish(db, _workbooks(files))}
