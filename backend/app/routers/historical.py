import re
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models.price import HistoricalPrice
from app.models.tender import Tender
from app.schemas.historical import ImportRequest, ImportResponse, ParseResponse
from app.services.analytics_refresh import refresh_item_price_stats
from app.services.currency import convert_to_lkr
from app.services.entities import (
    get_or_create_local_agent,
    get_or_create_manufacturer,
    get_or_create_trader,
    resolve_item,
)
from app.services.excel_parser import parse_upload

from app.services.usd import usd_now

router = APIRouter(
    prefix="/api/tenders",
    tags=["historical"],
    dependencies=[Depends(get_current_user)],
)


def _get_tender(tender_id: UUID, db: Session) -> Tender:
    tender = db.query(Tender).filter(Tender.id == tender_id).first()
    if not tender:
        raise HTTPException(status_code=404, detail="Tender not found")
    return tender


def _to_num(v) -> float | None:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r"[-+]?\d*\.?\d+", str(v).replace(",", ""))
    return float(m.group()) if m else None


def _spmc_only(tender):
    """SPMC bid-opening results only: private tenders don't feed the price history."""
    if (tender.tender_type or "spmc") != "spmc":
        raise HTTPException(status_code=422, detail="Historical results can only be uploaded to SPMC tenders")
    return tender


@router.post("/{tender_id}/historical/parse", response_model=ParseResponse)
async def parse_historical(
    tender_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    _spmc_only(_get_tender(tender_id, db))
    if not (file.filename or "").lower().endswith((".xlsx", ".xls")):
        raise HTTPException(status_code=400, detail="Please upload an Excel file")
    content = await file.read()
    try:
        return parse_upload(content)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not parse file: {exc}")


@router.post(
    "/{tender_id}/historical/import", response_model=ImportResponse
)
def import_historical(
    tender_id: UUID,
    body: ImportRequest,
    db: Session = Depends(get_db),
):
    tender = _spmc_only(_get_tender(tender_id, db))
    m = body.mapping

    def field(row: dict, key: str):
        header = m.get(key)
        if not header:
            return None
        return row.get(header)

    imported = 0
    skipped = 0
    created = 0
    matched = 0
    unmatched = 0

    for row in body.rows:
        raw_item_name = field(row, "item_name")
        if raw_item_name is None or str(raw_item_name).strip() == "":
            unmatched += 1
            continue
        raw_item_name = str(raw_item_name).strip()

        unit_price = _to_num(field(row, "unit_price"))
        currency = (field(row, "currency") or body.default_currency or "USD")
        currency = str(currency).strip().upper() or "USD"
        quantity = _to_num(field(row, "quantity"))
        unit = _clean_str(field(row, "unit"))
        standard = _clean_str(field(row, "standard"))
        local_agent_raw = _clean_str(field(row, "local_agent"))
        manufacturer_raw = _clean_str(field(row, "manufacturer"))
        trader_raw = _clean_str(field(row, "trader"))

        # Duplicate detection: same tender + item name + agent + price.
        dup = (
            db.query(HistoricalPrice)
            .filter(
                HistoricalPrice.tender_id == tender_id,
                func.lower(HistoricalPrice.raw_item_name) == raw_item_name.lower(),
                HistoricalPrice.unit_price == unit_price,
            )
            .filter(
                func.coalesce(func.lower(HistoricalPrice.local_agent_raw), "")
                == (local_agent_raw or "").lower()
            )
            .first()
        )
        if dup:
            skipped += 1
            continue

        # Resolve / create entities.
        override_id = row.get("_item_id")
        item = None
        match = None
        if override_id:
            from app.models.item import Item

            item = db.query(Item).filter(Item.id == override_id).first()
        if item is None:
            item, match = resolve_item(
                db,
                raw_item_name,
                standard=standard,
                unit=unit,
                threshold=body.match_threshold,
                source=tender.reference,
            )
        if match:
            matched += 1
        elif item is not None:
            created += 1

        agent = get_or_create_local_agent(db, local_agent_raw)
        trader = get_or_create_trader(db, trader_raw)
        mfr = get_or_create_manufacturer(db, manufacturer_raw)

        price_lkr, rate_used = convert_to_lkr(db, unit_price, currency)

        db.add(
            HistoricalPrice(
                tender_id=tender_id,
                item_id=item.id if item else None,
                raw_item_name=raw_item_name,
                quantity=quantity,
                unit=unit,
                standard=standard,
                local_agent_id=agent.id if agent else None,
                local_agent_raw=local_agent_raw,
                manufacturer_id=mfr.id if mfr else None,
                manufacturer_raw=manufacturer_raw,
                trader_id=trader.id if trader else None,
                trader_raw=trader_raw,
                unit_price=unit_price,
                currency=currency,
                unit_price_lkr=price_lkr,
                exchange_rate_used=rate_used,
                unit_price_usd=usd_now(db, unit_price, currency, price_lkr),
            )
        )
        imported += 1

    db.commit()

    _recompute_lowest_flags(db, tender_id)
    db.commit()

    # Refresh the benchmark materialized view.
    try:
        refresh_item_price_stats(db)
    except Exception:
        db.rollback()

    return ImportResponse(
        imported=imported,
        skipped_duplicates=skipped,
        items_created=created,
        items_matched=matched,
        unmatched_rows=unmatched,
    )


def _clean_str(v) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return s or None


def _recompute_lowest_flags(db: Session, tender_id: UUID) -> None:
    """Mark the lowest (USD) price per item within this tender."""
    rows = (
        db.query(HistoricalPrice)
        .filter(
            HistoricalPrice.tender_id == tender_id,
            HistoricalPrice.item_id.isnot(None),
        )
        .all()
    )
    by_item: dict = {}
    for r in rows:
        r.is_lowest_in_tender = False
        if r.unit_price_usd is None:
            continue
        cur = by_item.get(r.item_id)
        if cur is None or r.unit_price_usd < cur.unit_price_usd:
            by_item[r.item_id] = r
    for r in by_item.values():
        r.is_lowest_in_tender = True
