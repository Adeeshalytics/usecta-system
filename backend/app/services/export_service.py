"""Excel export builders (openpyxl). Each returns an in-memory BytesIO."""
from io import BytesIO
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.price import ItemDocument, TenderItem, TraderQuote
from app.models.tender import BidBond, Tender
from app.models.trader import Trader
from app.schemas.document import DOCUMENT_TYPES
from app.services.benchmarks import get_price_stats_bulk
from app.services.usd import current_usd_rate, usd


def _wb_to_bytes(wb) -> BytesIO:
    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _header(ws, cols):
    from openpyxl.styles import Font

    ws.append(cols)
    for c in ws[1]:
        c.font = Font(bold=True)


def bid_schedule(db: Session, tender: Tender) -> BytesIO:
    import openpyxl

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Bid Schedule"
    _header(
        ws,
        ["#", "Item", "Qty", "Unit", "Standard", "Selected trader", "Trader price",
         "Trader price (USD)", "Historical Lowest (USD)", "Diff %", "Status", "Notes"],
    )

    items = (
        db.query(TenderItem)
        .filter(TenderItem.tender_id == tender.id)
        .order_by(TenderItem.item_number.nullslast(), TenderItem.created_at)
        .all()
    )
    stats = get_price_stats_bulk(db, [ti.item_id for ti in items if ti.item_id])
    today_usd = current_usd_rate(db)  # only for quotes in a currency other than USD

    for ti in items:
        sel = (
            db.query(TraderQuote)
            .filter(TraderQuote.tender_item_id == ti.id, TraderQuote.selected.is_(True))
            .first()
        )
        trader_name = ""
        bid = None
        quoted = ""
        if sel:
            bid = usd(sel.unit_price, sel.currency, sel.unit_price_lkr, today_usd)
            quoted = f"{sel.currency} {float(sel.unit_price):,.2f}"
            if sel.trader_id:
                tr = db.query(Trader).filter(Trader.id == sel.trader_id).first()
                trader_name = tr.company_name if tr else ""
        lowest = stats.get(str(ti.item_id), {}).get("lowest_usd") if ti.item_id else None
        diff = None
        status = "no_history"
        if bid is not None and lowest:
            diff = round((bid - lowest) / lowest * 100, 2)
            status = "green" if diff <= 0 else "amber" if diff <= 10 else "red"
        ws.append(
            [
                ti.item_number,
                ti.raw_item_name,
                float(ti.quantity) if ti.quantity is not None else None,
                ti.unit,
                ti.standard,
                trader_name,
                quoted,
                bid,
                lowest,
                diff,
                status,
                ti.notes,
            ]
        )
    return _wb_to_bytes(wb)


def bond_register(db: Session, tender: Tender) -> BytesIO:
    import openpyxl

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Bid Bonds"
    _header(
        ws,
        ["Bank", "Amount", "Currency", "Issue Date", "Expiry Date", "Status", "Notes"],
    )
    bonds = db.query(BidBond).filter(BidBond.tender_id == tender.id).all()
    for b in bonds:
        ws.append(
            [
                b.bank_name,
                float(b.amount) if b.amount is not None else None,
                b.currency,
                b.issue_date.isoformat() if b.issue_date else None,
                b.expiry_date.isoformat() if b.expiry_date else None,
                b.status,
                b.notes,
            ]
        )
    return _wb_to_bytes(wb)


def compliance_checklist(db: Session, tender: Tender) -> BytesIO:
    import openpyxl

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Compliance"
    _header(ws, ["#", "Item"] + DOCUMENT_TYPES)

    items = (
        db.query(TenderItem)
        .filter(TenderItem.tender_id == tender.id)
        .order_by(TenderItem.item_number.nullslast(), TenderItem.created_at)
        .all()
    )
    item_ids = [i.id for i in items]
    docs = (
        db.query(ItemDocument).filter(ItemDocument.tender_item_id.in_(item_ids)).all()
        if item_ids
        else []
    )
    doc_map = {(d.tender_item_id, d.document_type): d.status for d in docs}

    for ti in items:
        row = [ti.item_number, ti.raw_item_name]
        for dt in DOCUMENT_TYPES:
            row.append(doc_map.get((ti.id, dt), "not_requested"))
        ws.append(row)
    return _wb_to_bytes(wb)
