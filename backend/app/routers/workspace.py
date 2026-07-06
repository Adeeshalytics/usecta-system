from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item
from app.models.price import TenderItem, TraderQuote
from app.models.tender import Tender
from app.models.trader import Trader
from app.schemas.workspace import (
    ComparisonResponse,
    ItemComparison,
    QuoteComparison,
    QuoteCreate,
    QuoteOut,
    TenderItemCreate,
    TenderItemOut,
    UploadItemsResponse,
)
from app.services.benchmarks import get_price_stats_bulk
from app.services.currency import convert_to_lkr
from app.services.entities import resolve_item
from app.services.price_calculator import calculate_bid_price, price_vs_historical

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
    margin = float(body.your_margin_pct) if body.your_margin_pct is not None else 15.0
    freight = float(body.freight_estimate_lkr or 0)
    duty = float(body.customs_duty_pct or 0)

    bid_price = None
    if rate is not None:
        calc = calculate_bid_price(
            supplier_price=float(body.unit_price),
            exchange_rate=rate,
            freight_lkr=freight,
            customs_duty_pct=duty,
            agent_margin_pct=margin,
        )
        bid_price = calc["bid_price_lkr"]

    quote = TraderQuote(
        tender_item_id=body.tender_item_id,
        trader_id=body.trader_id,
        unit_price=body.unit_price,
        currency=body.currency.upper(),
        unit_price_lkr=price_lkr,
        exchange_rate_used=rate,
        quote_date=body.quote_date,
        valid_until=body.valid_until,
        your_margin_pct=body.your_margin_pct,
        your_bid_price_lkr=bid_price,
        freight_estimate_lkr=body.freight_estimate_lkr,
        customs_duty_pct=body.customs_duty_pct,
        notes=body.notes,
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
        selected_bid = None
        for q in quotes_by_item[ti.id]:
            bid = float(q.your_bid_price_lkr) if q.your_bid_price_lkr is not None else (
                float(q.unit_price_lkr) if q.unit_price_lkr is not None else None
            )
            cmp = price_vs_historical(bid, lowest) if bid is not None else {
                "status": "no_history",
                "diff_pct": None,
            }
            if q.selected:
                selected_bid = bid
            q_out.append(
                QuoteComparison(
                    id=q.id,
                    trader_id=q.trader_id,
                    trader_name=traders.get(q.trader_id),
                    unit_price=float(q.unit_price),
                    currency=q.currency,
                    unit_price_lkr=float(q.unit_price_lkr)
                    if q.unit_price_lkr is not None
                    else None,
                    your_bid_price_lkr=bid,
                    your_margin_pct=float(q.your_margin_pct)
                    if q.your_margin_pct is not None
                    else None,
                    selected=q.selected,
                    status=cmp["status"],
                    diff_pct=cmp["diff_pct"],
                )
            )

        if ti.status == "ready":
            ready += 1
        elif not quotes_by_item[ti.id]:
            pending += 1
        if selected_bid is not None:
            item_status = price_vs_historical(selected_bid, lowest)["status"]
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
                quotes=q_out,
                selected_bid_price_lkr=selected_bid,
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
