from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item
from app.models.price import HistoricalPrice, LocalAgent, TenderItem, TraderQuote
from app.models.tender import Tender
from app.models.trader import Trader
from app.schemas.workspace import (
    ComparisonResponse,
    ItemComparison,
    QuoteComparison,
    QuoteCreate,
    QuoteOut,
    TenderItemCreate,
    TenderItemNotes,
    TenderItemOut,
    UploadItemsResponse,
)
from app.services.benchmarks import get_price_stats_bulk
from app.services.currency import convert_to_lkr
from app.services.entities import get_or_create_trader, resolve_item
from app.services.price_calculator import price_vs_historical

router = APIRouter(
    prefix="/api",
    tags=["workspace"],
    dependencies=[Depends(get_current_user)],
)


def _get_tender(tender_id: UUID, db: Session) -> Tender:
    tender = db.query(Tender).filter(Tender.id == tender_id).first()
    if not tender:
        raise HTTPException(status_code=404, detail="Tender not found")
    return tender


# ---- tender items ----


@router.get("/tenders/{tender_id}/items", response_model=list[TenderItemOut])
def list_items(tender_id: UUID, db: Session = Depends(get_db)):
    _get_tender(tender_id, db)
    return (
        db.query(TenderItem)
        .filter(TenderItem.tender_id == tender_id)
        .order_by(TenderItem.item_number.nullslast(), TenderItem.created_at)
        .all()
    )


@router.post(
    "/tenders/{tender_id}/items", response_model=TenderItemOut, status_code=201
)
def add_item(
    tender_id: UUID, body: TenderItemCreate, db: Session = Depends(get_db)
):
    tender = _get_tender(tender_id, db)
    item_id = body.item_id
    if item_id is None:
        item, _ = resolve_item(
            db,
            body.item_name,
            standard=body.standard,
            unit=body.unit,
            source=tender.reference,
        )
        item_id = item.id if item else None
    ti = TenderItem(
        tender_id=tender_id,
        item_id=item_id,
        raw_item_name=body.item_name,
        item_number=body.item_number,
        quantity=body.quantity,
        unit=body.unit,
        standard=body.standard,
        notes=body.notes,
    )
    db.add(ti)
    db.commit()
    db.refresh(ti)
    return ti


@router.delete("/tenders/{tender_id}/items/{item_id}", status_code=204)
def delete_item(tender_id: UUID, item_id: UUID, db: Session = Depends(get_db)):
    ti = (
        db.query(TenderItem)
        .filter(TenderItem.id == item_id, TenderItem.tender_id == tender_id)
        .first()
    )
    if not ti:
        raise HTTPException(status_code=404, detail="Tender item not found")
    db.delete(ti)
    db.commit()


@router.patch("/tenders/{tender_id}/items/{item_id}/notes", response_model=TenderItemOut)
def update_item_notes(tender_id: UUID, item_id: UUID, body: TenderItemNotes, db: Session = Depends(get_db)):
    ti = (
        db.query(TenderItem)
        .filter(TenderItem.id == item_id, TenderItem.tender_id == tender_id)
        .first()
    )
    if not ti:
        raise HTTPException(status_code=404, detail="Tender item not found")
    ti.notes = (body.notes or "").strip() or None
    db.commit()
    db.refresh(ti)
    return ti


@router.post(
    "/tenders/{tender_id}/upload-items", response_model=UploadItemsResponse
)
async def upload_items(
    tender_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    tender = _get_tender(tender_id, db)
    name = (file.filename or "").lower()
    content = await file.read()

    parsed_rows: list[dict] = []
    if name.endswith((".xlsx", ".xls")):
        from app.services.excel_parser import detect_columns, read_excel

        headers, rows = read_excel(content)
        mapping = detect_columns(headers)
        for r in rows:
            item_name = r.get(mapping.get("item_name", ""))
            if not item_name:
                continue
            parsed_rows.append(
                {
                    "raw_item_name": str(item_name).strip(),
                    "quantity": r.get(mapping.get("quantity", "")),
                    "unit": r.get(mapping.get("unit", "")),
                    "standard": r.get(mapping.get("standard", "")),
                }
            )
    elif name.endswith(".pdf"):
        from app.services.pdf_parser import extract_items

        parsed_rows = extract_items(content)
    else:
        raise HTTPException(
            status_code=400, detail="Upload an Excel or PDF item list"
        )

    added = matched = unmatched = 0
    for idx, r in enumerate(parsed_rows, start=1):
        raw = r.get("raw_item_name")
        if not raw:
            continue
        item, match = resolve_item(
            db, raw, standard=r.get("standard"), unit=r.get("unit"),
            source=tender.reference,
        )
        if match:
            matched += 1
        else:
            unmatched += 1
        db.add(
            TenderItem(
                tender_id=tender_id,
                item_id=item.id if item else None,
                raw_item_name=raw,
                item_number=idx,
                quantity=_num(r.get("quantity")),
                unit=_clean(r.get("unit")),
                standard=_clean(r.get("standard")),
            )
        )
        added += 1
    db.commit()
    return UploadItemsResponse(added=added, matched=matched, unmatched=unmatched)


# ---- quotes ----


@router.post("/workspace/{tender_id}/quotes", response_model=QuoteOut, status_code=201)
def add_quote(
    tender_id: UUID, body: QuoteCreate, db: Session = Depends(get_db)
):
    _get_tender(tender_id, db)
    ti = (
        db.query(TenderItem)
        .filter(
            TenderItem.id == body.tender_item_id,
            TenderItem.tender_id == tender_id,
        )
        .first()
    )
    if not ti:
        raise HTTPException(status_code=404, detail="Tender item not found")

    price_lkr, rate = convert_to_lkr(db, float(body.unit_price), body.currency)
    trader_id = body.trader_id
    if trader_id is None and body.trader_name:
        # Typed name: reuse the trader if it exists (any case), else add it.
        trader = get_or_create_trader(db, body.trader_name)
        trader_id = trader.id if trader else None

    quote = TraderQuote(
        tender_item_id=body.tender_item_id,
        trader_id=trader_id,
        unit_price=body.unit_price,
        currency=body.currency.upper(),
        unit_price_lkr=price_lkr,
        exchange_rate_used=rate,
        quote_date=body.quote_date,
        valid_until=body.valid_until,
        notes=(body.notes or "").strip() or None,
    )
    db.add(quote)
    if ti.status == "pending":
        ti.status = "quoting"
    db.commit()
    db.refresh(quote)
    # Recalculate trader performance on new quote activity.
    if quote.trader_id:
        from app.services import performance_scorer

        performance_scorer.recalculate(db, quote.trader_id)
    return quote


@router.patch("/workspace/{tender_id}/quotes/{quote_id}/select", response_model=QuoteOut)
def select_quote(
    tender_id: UUID, quote_id: UUID, db: Session = Depends(get_db)
):
    quote = db.query(TraderQuote).filter(TraderQuote.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quote not found")
    # Unselect sibling quotes for the same tender item.
    db.query(TraderQuote).filter(
        TraderQuote.tender_item_id == quote.tender_item_id
    ).update({TraderQuote.selected: False})
    quote.selected = True
    ti = db.query(TenderItem).filter(TenderItem.id == quote.tender_item_id).first()
    if ti:
        ti.status = "ready"
    db.commit()
    db.refresh(quote)
    return quote


# ---- comparison ----


@router.get("/workspace/{tender_id}/comparison", response_model=ComparisonResponse)
def comparison(tender_id: UUID, db: Session = Depends(get_db)):
    tender = _get_tender(tender_id, db)
    items = (
        db.query(TenderItem)
        .filter(TenderItem.tender_id == tender_id)
        .order_by(TenderItem.item_number.nullslast(), TenderItem.created_at)
        .all()
    )
    item_ids = [ti.item_id for ti in items if ti.item_id]
    stats = get_price_stats_bulk(db, item_ids)
    previous = _previous_tender_lowest(db, tender, item_ids)

    # Trader name lookup.
    trader_ids = set()
    quotes_by_item: dict = {}
    for ti in items:
        qs = (
            db.query(TraderQuote)
            .filter(TraderQuote.tender_item_id == ti.id)
            .order_by(TraderQuote.created_at)
            .all()
        )
        quotes_by_item[ti.id] = qs
        for q in qs:
            if q.trader_id:
                trader_ids.add(q.trader_id)
    traders = {
        t.id: t.company_name
        for t in db.query(Trader).filter(Trader.id.in_(trader_ids)).all()
    } if trader_ids else {}

    out_items: list[ItemComparison] = []
    ready = pending = flagged = 0
    for ti in items:
        st = stats.get(str(ti.item_id)) if ti.item_id else None
        lowest = st["lowest"] if st else None

        q_out: list[QuoteComparison] = []
        selected_price = None
        for q in quotes_by_item[ti.id]:
            price = float(q.unit_price_lkr) if q.unit_price_lkr is not None else None
            cmp = price_vs_historical(price, lowest) if price is not None else {
                "status": "no_history",
                "diff_pct": None,
            }
            if q.selected:
                selected_price = price
            q_out.append(
                QuoteComparison(
                    id=q.id,
                    trader_id=q.trader_id,
                    trader_name=traders.get(q.trader_id),
                    unit_price=float(q.unit_price),
                    currency=q.currency,
                    unit_price_lkr=price,
                    selected=q.selected,
                    status=cmp["status"],
                    diff_pct=cmp["diff_pct"],
                    notes=q.notes,
                )
            )

        if ti.status == "ready":
            ready += 1
        elif not quotes_by_item[ti.id]:
            pending += 1
        if selected_price is not None:
            item_status = price_vs_historical(selected_price, lowest)["status"]
            if item_status == "red":
                flagged += 1

        out_items.append(
            ItemComparison(
                tender_item_id=ti.id,
                item_id=ti.item_id,
                item_name=ti.raw_item_name or "",
                item_number=ti.item_number,
                quantity=float(ti.quantity) if ti.quantity is not None else None,
                unit=ti.unit,
                standard=ti.standard,
                status=ti.status,
                historical_lowest=lowest,
                historical_average=st["average"] if st else None,
                historical_highest=st["highest"] if st else None,
                historical_records=st["records"] if st else 0,
                lowest_price_detail=st["lowest_price_detail"] if st else None,
                previous_tender_lowest=previous.get(ti.item_id),
                notes=ti.notes,
                quotes=q_out,
            )
        )

    return ComparisonResponse(
        tender_id=tender.id,
        tender_reference=tender.reference,
        items=out_items,
        summary={
            "total": len(items),
            "ready": ready,
            "pending_quotes": pending,
            "flagged": flagged,
        },
    )


def _previous_tender_lowest(db: Session, tender: Tender, item_ids: list) -> dict:
    """item_id -> the lowest bid in the most recent earlier tender that priced it."""
    if not item_ids:
        return {}
    q = (
        db.query(HistoricalPrice, Tender, LocalAgent)
        .join(Tender, Tender.id == HistoricalPrice.tender_id)
        .outerjoin(LocalAgent, LocalAgent.id == HistoricalPrice.local_agent_id)
        .filter(HistoricalPrice.item_id.in_(item_ids), HistoricalPrice.unit_price_lkr.isnot(None),
                Tender.id != tender.id)
    )
    if tender.closing_date:
        q = q.filter(Tender.closing_date < tender.closing_date)
    latest: dict = {}  # item_id -> (tender sort key, lowest row)
    for hp, t, agent in q:
        key = (t.closing_date or datetime.min, t.reference)
        cur = latest.get(hp.item_id)
        if cur is None or key > cur[0] or (key == cur[0] and hp.unit_price_lkr < cur[1][0].unit_price_lkr):
            latest[hp.item_id] = (key, (hp, t, agent))
    return {
        item_id: {
            "tender_reference": t.reference,
            "price_original": float(hp.unit_price) if hp.unit_price is not None else None,
            "currency": hp.currency,
            "price_lkr": float(hp.unit_price_lkr),
            "local_agent_name": agent.name if agent else hp.local_agent_raw,
        }
        for item_id, (_, (hp, t, agent)) in latest.items()
    }


def _num(v):
    if v is None:
        return None
    try:
        return float(str(v).replace(",", ""))
    except ValueError:
        return None


def _clean(v):
    if v is None:
        return None
    s = str(v).strip()
    return s or None
