from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.tender import BidBond, Tender

router = APIRouter(prefix="/api/calendar", tags=["calendar"])


@router.get("/deadlines", dependencies=[Depends(get_current_user)])
def deadlines(db: Session = Depends(get_db)):
    """All upcoming deadline events across non-cancelled tenders."""
    events: list[dict] = []

    tenders = (
        db.query(Tender)
        .filter(Tender.status != "cancelled")
        .all()
    )
    tender_by_id = {t.id: t for t in tenders}

    for t in tenders:
        if t.closing_date:
            events.append(
                {
                    "type": "closing",
                    "date": t.closing_date.isoformat(),
                    "tender_id": str(t.id),
                    "tender_reference": t.reference,
                    "label": f"{t.reference} closes",
                }
            )
        if t.pre_bid_date:
            events.append(
                {
                    "type": "pre_bid",
                    "date": t.pre_bid_date.isoformat(),
                    "tender_id": str(t.id),
                    "tender_reference": t.reference,
                    "label": f"{t.reference} pre-bid meeting",
                }
            )

    bonds = (
        db.query(BidBond)
        .filter(BidBond.expiry_date.isnot(None), BidBond.status == "active")
        .all()
    )
    for b in bonds:
        t = tender_by_id.get(b.tender_id)
        events.append(
            {
                "type": "bid_bond_expiry",
                "date": b.expiry_date.isoformat(),
                "tender_id": str(b.tender_id) if b.tender_id else None,
                "tender_reference": t.reference if t else None,
                "label": f"Bid bond expiry ({b.bank_name or 'bank'})",
            }
        )

    events.sort(key=lambda e: e["date"])
    return events
