"""Unified company directory: traders, manufacturers and local agents.

Each company's history is built from historical tender prices (every row names
the local agent that bid, plus the manufacturer / trader behind it) and, for
traders, the quotes they gave USECTA in tender workspaces.
"""
from collections import Counter
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.deps import get_current_user
from app.models.item import Item
from app.models.manufacturer import Manufacturer
from app.models.price import HistoricalPrice, LocalAgent, TenderItem, TraderQuote
from app.models.tender import BidSubmission, BidSubmissionItem, Tender
from app.models.trader import Trader
from app.schemas.company import (
    AssociatedCompany,
    CompanyDetail,
    CompanyHistoryRow,
    CompanyRef,
    CompanyRow,
    CompanyType,
)
from app.services.usd import current_usd_rate, tender_usd_rates, usd

router = APIRouter(
    prefix="/api/companies",
    tags=["companies"],
    dependencies=[Depends(get_current_user)],
)

# type -> (model, name column, historical_prices FK column)
_SPEC = {
    "trader": (Trader, Trader.company_name, HistoricalPrice.trader_id),
    "manufacturer": (Manufacturer, Manufacturer.name, HistoricalPrice.manufacturer_id),
    "agent": (LocalAgent, LocalAgent.name, HistoricalPrice.local_agent_id),
}


def _f(v) -> float | None:
    return float(v) if v is not None else None


def _quote_keys(db: Session, trader_id: UUID | None = None) -> set[tuple]:
    """(tender_id, item_id, trader_id, unit_price) of workspace quotes. The
    2026 quotes were also imported as agent-less price history; these keys let
    us show each of them once, as a quote."""
    q = db.query(
        TenderItem.tender_id, TenderItem.item_id, TraderQuote.trader_id, TraderQuote.unit_price
    ).join(TenderItem, TenderItem.id == TraderQuote.tender_item_id)
    if trader_id:
        q = q.filter(TraderQuote.trader_id == trader_id)
    return {(t, i, tr, round(float(p), 4)) for t, i, tr, p in q if p is not None}


def _is_quote_copy(hp: HistoricalPrice, quote_keys: set[tuple]) -> bool:
    return (
        hp.local_agent_id is None
        and hp.unit_price is not None
        and (hp.tender_id, hp.item_id, hp.trader_id, round(float(hp.unit_price), 4)) in quote_keys
    )


@router.get("", response_model=list[CompanyRow])
def list_companies(
    type: CompanyType | None = Query(default=None),
    q: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    quote_counts = dict(
        db.query(TraderQuote.trader_id, func.count(TraderQuote.id))
        .group_by(TraderQuote.trader_id)
        .all()
    )
    quote_keys = _quote_keys(db)
    bids: dict[str, Counter] = {t: Counter() for t in _SPEC}
    lowest: dict[str, Counter] = {t: Counter() for t in _SPEC}
    for hp in db.query(HistoricalPrice):
        quote_copy = _is_quote_copy(hp, quote_keys)
        for ctype, (_, _, fk) in _SPEC.items():
            cid = getattr(hp, fk.key)
            if cid is None or (ctype == "trader" and quote_copy):
                continue
            bids[ctype][cid] += 1
            if hp.is_lowest_in_tender:
                lowest[ctype][cid] += 1

    out: list[CompanyRow] = []
    for ctype, (model, name_col, _) in _SPEC.items():
        if type and type != ctype:
            continue
        query = db.query(model)
        if q:
            query = query.filter(name_col.ilike(f"%{q}%"))
        for c in query.all():
            out.append(
                CompanyRow(
                    id=c.id,
                    type=ctype,
                    name=getattr(c, name_col.key),
                    country=c.country,
                    bid_count=bids[ctype][c.id],
                    lowest_count=lowest[ctype][c.id],
                    quote_count=quote_counts.get(c.id, 0) if ctype == "trader" else 0,
                )
            )
    out.sort(key=lambda r: r.name.lower())
    return out


def _usecta_prices(db: Session) -> dict[tuple, tuple]:
    """USECTA's own bid per (tender_id, item_id) as (LKR, USD): historical rows
    where USECTA is the local agent, overridden by recorded bid submissions."""
    prices: dict[tuple, tuple] = {}
    usecta_ids = [
        a.id
        for a in db.query(LocalAgent)
        .filter(LocalAgent.name.ilike(f"{settings.OWN_AGENT_NAME}%"))
        .all()
    ]
    if usecta_ids:
        for hp in db.query(HistoricalPrice).filter(
            HistoricalPrice.local_agent_id.in_(usecta_ids),
            HistoricalPrice.unit_price_usd.isnot(None),
        ):
            prices[(hp.tender_id, hp.item_id)] = (_f(hp.unit_price_lkr), float(hp.unit_price_usd))
    rows = (
        db.query(BidSubmission.tender_id, TenderItem.item_id, BidSubmissionItem.final_bid_price_lkr)
        .join(BidSubmission, BidSubmission.id == BidSubmissionItem.submission_id)
        .join(TenderItem, TenderItem.id == BidSubmissionItem.tender_item_id)
        .filter(BidSubmissionItem.final_bid_price_lkr.isnot(None))
        .all()
    )
    rates = tender_usd_rates(db, {r[0] for r in rows})
    for tender_id, item_id, price in rows:
        prices[(tender_id, item_id)] = (float(price), usd(None, "LKR", price, rates.get(tender_id)))
    return prices


@router.get("/{ctype}/{company_id}", response_model=CompanyDetail)
def get_company(ctype: CompanyType, company_id: UUID, db: Session = Depends(get_db)):
    model, name_col, fk = _SPEC[ctype]
    company = db.query(model).filter(model.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    detail = CompanyDetail(
        id=company.id,
        type=ctype,
        name=getattr(company, name_col.key),
        country=company.country,
        notes=company.notes,
    )
    if ctype == "trader":
        for f in ("contact_person", "email", "phone", "whatsapp"):
            setattr(detail, f, getattr(company, f))
    elif ctype == "manufacturer":
        for f in ("gmp_status", "gmp_expiry", "ndqal_registered", "ndqal_expiry", "website"):
            setattr(detail, f, getattr(company, f))

    hist = (
        db.query(HistoricalPrice, Item, Tender)
        .outerjoin(Item, Item.id == HistoricalPrice.item_id)
        .outerjoin(Tender, Tender.id == HistoricalPrice.tender_id)
        .filter(fk == company_id)
        .all()
    )
    quotes = []
    if ctype == "trader":
        quotes = (
            db.query(TraderQuote, TenderItem, Item, Tender)
            .join(TenderItem, TenderItem.id == TraderQuote.tender_item_id)
            .outerjoin(Item, Item.id == TenderItem.item_id)
            .join(Tender, Tender.id == TenderItem.tender_id)
            .filter(TraderQuote.trader_id == company_id)
            .all()
        )

    quote_keys = _quote_keys(db, company_id) if ctype == "trader" else set()
    hist = [(hp, item, t) for hp, item, t in hist if not _is_quote_copy(hp, quote_keys)]

    # Lowest LKR price per tender item, across every row in that tender.
    keys = {(hp.tender_id, hp.item_id) for hp, _, _ in hist} | {
        (t.id, ti.item_id) for _, ti, _, t in quotes
    }
    tender_ids = {k[0] for k in keys if k[0]}
    # Lowest bid per tender item: lowest in USD (LKR kept for reference).
    lowest_usd: dict[tuple, float] = {}
    lowest: dict[tuple, float | None] = {}
    if tender_ids:
        for r in (
            db.query(HistoricalPrice)
            .filter(HistoricalPrice.tender_id.in_(tender_ids), HistoricalPrice.unit_price_usd.isnot(None))
        ):
            k = (r.tender_id, r.item_id)
            if k not in lowest_usd or float(r.unit_price_usd) < lowest_usd[k]:
                lowest_usd[k] = float(r.unit_price_usd)
                lowest[k] = _f(r.unit_price_lkr)
    today_usd = current_usd_rate(db)  # only for current trader quotes in another currency

    # Names for every related company referenced by these rows.
    def names(model_, name_attr, ids):
        ids = {i for i in ids if i}
        if not ids:
            return {}
        return {c.id: getattr(c, name_attr) for c in db.query(model_).filter(model_.id.in_(ids))}

    agent_names = names(LocalAgent, "name", [hp.local_agent_id for hp, _, _ in hist])
    mfr_names = names(Manufacturer, "name", [hp.manufacturer_id for hp, _, _ in hist])
    trader_names = names(
        Trader,
        "company_name",
        [hp.trader_id for hp, _, _ in hist] + [q.trader_id for q, _, _, _ in quotes],
    )

    def ref(ids_to_names, i):
        return CompanyRef(id=i, name=ids_to_names[i]) if i in ids_to_names else None

    usecta = _usecta_prices(db)
    rows: list[CompanyHistoryRow] = []

    def diff(price, low):
        if price is None or not low:
            return None
        return round((price - low) / low * 100, 2)

    for hp, item, t in hist:
        price = _f(hp.unit_price_lkr)
        low = lowest.get((hp.tender_id, hp.item_id))
        price_usd = _f(hp.unit_price_usd)
        low_usd = lowest_usd.get((hp.tender_id, hp.item_id))
        rows.append(
            CompanyHistoryRow(
                source="tender_bid",
                tender_id=hp.tender_id,
                tender_reference=t.reference if t else None,
                item_id=hp.item_id,
                item_name=item.canonical_name if item else (hp.raw_item_name or ""),
                quantity=_f(hp.quantity),
                unit=hp.unit,
                unit_price=_f(hp.unit_price),
                tt_unit_price=_f(hp.tt_unit_price),
                currency=hp.currency,
                unit_price_lkr=price,
                unit_price_usd=price_usd,
                is_lowest_in_tender=bool(hp.is_lowest_in_tender),
                tender_lowest_lkr=low,
                tender_lowest_usd=low_usd,
                diff_pct=diff(price_usd, low_usd),
                local_agent=ref(agent_names, hp.local_agent_id),
                manufacturer=ref(mfr_names, hp.manufacturer_id),
                trader=ref(trader_names, hp.trader_id),
                usecta_price_lkr=(usecta.get((hp.tender_id, hp.item_id)) or (None, None))[0],
                usecta_price_usd=(usecta.get((hp.tender_id, hp.item_id)) or (None, None))[1],
            )
        )
    for q, ti, item, t in quotes:
        price = _f(q.unit_price_lkr)
        low = lowest.get((t.id, ti.item_id))
        price_usd = usd(q.unit_price, q.currency, q.unit_price_lkr, today_usd)
        low_usd = lowest_usd.get((t.id, ti.item_id))
        rows.append(
            CompanyHistoryRow(
                source="quote",
                tender_id=t.id,
                tender_reference=t.reference,
                item_id=ti.item_id,
                item_name=item.canonical_name if item else (ti.raw_item_name or ""),
                quantity=_f(ti.quantity),
                unit=ti.unit,
                unit_price=_f(q.unit_price),
                currency=q.currency,
                unit_price_lkr=price,
                unit_price_usd=price_usd,
                is_lowest_in_tender=False,
                tender_lowest_lkr=low,
                tender_lowest_usd=low_usd,
                diff_pct=diff(price_usd, low_usd),
                local_agent=None,
                manufacturer=None,
                trader=ref(trader_names, q.trader_id),
                usecta_price_lkr=_f(q.your_bid_price_lkr)
                or (usecta.get((t.id, ti.item_id)) or (None, None))[0],
                usecta_price_usd=usd(None, "LKR", q.your_bid_price_lkr, today_usd) if q.your_bid_price_lkr
                else (usecta.get((t.id, ti.item_id)) or (None, None))[1],
                selected=bool(q.selected),
            )
        )
    # Newest tender first, items alphabetical within a tender.
    rows.sort(key=lambda r: r.item_name.lower())
    rows.sort(key=lambda r: r.tender_reference or "", reverse=True)
    detail.history = rows

    detail.bid_count = sum(1 for r in rows if r.source == "tender_bid")
    detail.lowest_count = sum(1 for r in rows if r.is_lowest_in_tender)
    detail.quote_count = sum(1 for r in rows if r.source == "quote")
    detail.tender_count = len({r.tender_id for r in rows if r.tender_id})

    def associated(attr: str) -> list[AssociatedCompany]:
        counter: Counter = Counter()
        seen: dict = {}
        for r in rows:
            c = getattr(r, attr)
            if c and c.id != company_id:
                counter[c.id] += 1
                seen[c.id] = c.name
        return [AssociatedCompany(id=i, name=seen[i], count=n) for i, n in counter.most_common()]

    detail.local_agents = associated("local_agent")
    detail.manufacturers = associated("manufacturer")
    detail.traders = associated("trader")
    return detail
