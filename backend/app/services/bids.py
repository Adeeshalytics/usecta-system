"""My Bids: USECTA's bid price per tender item.

    bid price   = supplier price x (1 + margin %)          (USECTA's mark-up)
    commission  = (bid price - supplier price) x quantity   (converted to LKR)

The supplier price is automatic (the lowest accepted supplier-portal offer,
else the trader quote selected in the workspace) until someone picks another
offer / quote or types a price. Bids are compared with the lowest bid in the
most recent earlier SPMC tender.
"""
import math
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.models.bid import ItemBid
from app.models.item import Item
from app.models.portal import STAGE2_STATUSES, SupplierOffer
from app.models.price import ExchangeRate, TenderItem, TraderQuote
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.trader import Trader
from app.schemas.bids import BidRow, BidSheet, BidTenderSummary, BidTotals, LowestRef, PriceOption, RateInfo
from app.services.benchmarks import get_price_stats_bulk, previous_tender_lowest
from app.services.price_calculator import price_vs_historical

_OFFER_LABEL = {"accepted": "Accepted", "documents_submitted": "Documents submitted", "complete": "Complete"}


def _f(v) -> float | None:
    return float(v) if v is not None else None


def latest_rates(db: Session) -> dict[str, tuple[float, object]]:
    """currency -> (LKR per unit, rate date), newest rate per currency."""
    out: dict = {}
    for r in db.query(ExchangeRate).filter(ExchangeRate.to_currency == "LKR").order_by(ExchangeRate.rate_date):
        out[r.from_currency] = (float(r.rate), r.rate_date)
    return out


def _to_lkr(amount: float, currency: str | None, rates: dict) -> float | None:
    if currency == "LKR":
        return amount
    rate = rates.get(currency or "")
    return amount * rate[0] if rate else None


def max_margin_to_beat(supplier_price: float, target: float) -> float:
    """Highest margin (0.1% steps) whose bid stays below target. Negative when
    the supplier price is already at or above the target."""
    m = math.floor((target / supplier_price - 1) * 1000) / 10
    while m >= 0 and round(supplier_price * (1 + m / 100), 2) >= target:
        m = round(m - 0.1, 1)
    return m


def _options(db: Session, item_ids: list) -> dict:
    """tender item id -> price options (accepted portal offers, workspace quotes)."""
    out: dict = {}
    if not item_ids:
        return out
    for o, s in (
        db.query(SupplierOffer, Supplier)
        .join(Supplier, Supplier.id == SupplierOffer.supplier_id)
        .filter(SupplierOffer.tender_item_id.in_(item_ids), SupplierOffer.status.in_(STAGE2_STATUSES),
                SupplierOffer.unit_price.isnot(None))
    ):
        out.setdefault(o.tender_item_id, []).append(PriceOption(
            kind="portal", id=o.id, supplier_name=s.name, price=float(o.unit_price),
            currency=o.currency or "USD", label=_OFFER_LABEL.get(o.status, o.status)))
    quotes = db.query(TraderQuote).filter(TraderQuote.tender_item_id.in_(item_ids)).order_by(TraderQuote.created_at).all()
    names = {t.id: t.company_name for t in db.query(Trader).filter(
        Trader.id.in_({q.trader_id for q in quotes if q.trader_id}))} if quotes else {}
    for q in quotes:
        out.setdefault(q.tender_item_id, []).append(PriceOption(
            kind="workspace", id=q.id, supplier_name=names.get(q.trader_id), price=float(q.unit_price),
            currency=q.currency or "USD", label="Selected in workspace" if q.selected else "Workspace quote"))
    return out


def _auto(options: list[PriceOption], selected_quote_ids: set, rates: dict) -> PriceOption | None:
    portal = [o for o in options if o.kind == "portal"]
    if portal:  # lowest in USD (offers are quoted in USD)
        usd_rate = rates.get("USD", (None,))[0]
        return min(portal, key=lambda o: (o.price if o.currency == "USD"
                                          else (_to_lkr(o.price, o.currency, rates) or float("inf")) / (usd_rate or 1)))
    return next((o for o in options if o.kind == "workspace" and o.id in selected_quote_ids), None)


def _lowest_ref(d: dict | None, price_key: str) -> LowestRef | None:
    if not d:
        return None
    return LowestRef(tender_reference=d.get("tender_reference"), price=_f(d.get(price_key)),
                     currency=d.get("currency"), price_lkr=_f(d.get("price_lkr")),
                     local_agent_name=d.get("local_agent_name"))


@dataclass
class _Priced:
    """The items of one or more tenders, and what their bid prices are made of."""
    items: dict  # tender id -> [(tender item, master item)]
    bids: dict
    options: dict
    selected: set
    rates: dict


def _priced(db: Session, tenders: list[Tender]) -> _Priced:
    items: dict = {t.id: [] for t in tenders}
    for ti, item in (
        db.query(TenderItem, Item)
        .outerjoin(Item, Item.id == TenderItem.item_id)
        .filter(TenderItem.tender_id.in_(items))
        .order_by(TenderItem.item_number.asc().nullslast(), TenderItem.created_at)
    ):
        items[ti.tender_id].append((ti, item))
    ids = [ti.id for rows in items.values() for ti, _ in rows]
    return _Priced(
        items=items,
        bids={b.tender_item_id: b for b in db.query(ItemBid).filter(ItemBid.tender_item_id.in_(ids))} if ids else {},
        options=_options(db, ids),
        selected={q.id for q in db.query(TraderQuote.id).filter(
            TraderQuote.tender_item_id.in_(ids), TraderQuote.selected.is_(True))} if ids else set(),
        rates=latest_rates(db),
    )


def build_sheet(db: Session, tender: Tender) -> BidSheet:
    data = _priced(db, [tender])
    master_ids = [ti.item_id for ti, _ in data.items[tender.id] if ti.item_id]
    return _sheet(tender, data, get_price_stats_bulk(db, master_ids), previous_tender_lowest(db, tender, master_ids))


def _sheet(tender: Tender, data: _Priced, stats: dict, previous: dict) -> BidSheet:
    items, bids, options, selected, rates = (
        data.items[tender.id], data.bids, data.options, data.selected, data.rates)
    default_margin = _f(tender.default_margin_pct)
    has_bonds = (tender.tender_type or "spmc") == "spmc"  # private tenders have no bid bonds

    rows: list[BidRow] = []
    missing: set = set()
    for ti, item in items:
        b = bids.get(ti.id)
        opts = options.get(ti.id, [])
        source = b.source if b else None
        chosen = None
        if source == "portal":
            chosen = next((o for o in opts if o.kind == "portal" and o.id == b.supplier_offer_id), None)
        elif source == "workspace":
            chosen = next((o for o in opts if o.kind == "workspace" and o.id == b.trader_quote_id), None)
        auto = source is None or (source != "manual" and chosen is None)  # chosen offer gone: back to auto
        if source == "manual":
            price, currency, name = _f(b.supplier_price), b.currency or "USD", b.supplier_name
            kind = "manual"
        else:
            if auto:
                chosen = _auto(opts, selected, rates)
            price, currency, name = (chosen.price, chosen.currency, chosen.supplier_name) if chosen else (None, None, None)
            kind = chosen.kind if chosen else None

        margin = _f(b.margin_pct) if b and b.margin_pct is not None else default_margin
        bid = round(price * (1 + margin / 100), 2) if price is not None and margin is not None else None

        prev = previous.get(ti.item_id) if ti.item_id else None
        prev_in_ccy = None
        if prev and price is not None:
            if prev.get("currency") == currency and prev.get("price_original") is not None:
                prev_in_ccy = prev["price_original"]
            elif (lkr_per := _to_lkr(1.0, currency, rates)) and prev.get("price_lkr"):
                prev_in_ccy = prev["price_lkr"] / lkr_per
        cmp = price_vs_historical(bid, prev_in_ccy) if bid is not None else {"status": "no_history", "diff_pct": None}

        qty = _f(ti.quantity)
        per_unit = round(bid - price, 4) if bid is not None else None
        commission = None
        if per_unit is not None and qty is not None:
            commission = _to_lkr(per_unit * qty, currency, rates)
            if commission is None:
                missing.add(currency)
        st = stats.get(str(ti.item_id)) if ti.item_id else None

        rows.append(BidRow(
            tender_item_id=ti.id, item_number=ti.item_number,
            item_name=ti.raw_item_name or (item.canonical_name if item else f"Item {ti.item_number}"),
            quantity=qty, unit=ti.unit, source=kind, auto=auto and kind is not None,
            supplier_offer_id=chosen.id if chosen and chosen.kind == "portal" else None,
            trader_quote_id=chosen.id if chosen and chosen.kind == "workspace" else None,
            supplier_name=name, supplier_price=price, currency=currency, options=opts,
            previous_lowest=_lowest_ref(prev, "price_original"),
            historical_lowest=_lowest_ref(st["lowest_price_detail"] if st else None, "price_original"),
            margin_pct=margin, margin_is_default=not (b and b.margin_pct is not None),
            bid_price=bid, diff_vs_previous_pct=cmp["diff_pct"], status=cmp["status"],
            max_margin_to_beat=max_margin_to_beat(price, prev_in_ccy) if price and prev_in_ccy else None,
            commission_per_unit=per_unit,
            commission_lkr=round(commission, 2) if commission is not None else None,
            bid_bond_lkr=_f(ti.bid_security_amount) if has_bonds else None, bidding=bool(ti.bid_bond_selected),
            notes=b.notes if b else None,
        ))

    bidding = [r for r in rows if r.bidding]
    totals = BidTotals(
        items=len(rows), priced=sum(r.bid_price is not None for r in rows), bidding=len(bidding),
        commission_lkr=round(sum(r.commission_lkr or 0 for r in bidding), 2),
        bid_bond_lkr=round(sum(r.bid_bond_lkr or 0 for r in bidding), 2),
        missing_rates=sorted(c for c in missing if c),
    )
    return BidSheet(
        tender_id=tender.id, reference=tender.reference, title=tender.title, status=tender.status,
        tender_type=tender.tender_type or "spmc", closing_date=tender.closing_date, default_margin_pct=default_margin, totals=totals,
        rates=[RateInfo(currency=c, rate=r, rate_date=d) for c, (r, d) in sorted(rates.items())],
        rows=rows,
    )


def summaries(db: Session, tenders: list[Tender]) -> list[BidTenderSummary]:
    """The totals of every tender, loaded together. Past prices are left out: they
    only fill the comparison columns of a sheet, never its totals."""
    data = _priced(db, tenders)
    return [BidTenderSummary(**_sheet(t, data, {}, {}).model_dump(exclude={"rates", "rows"})) for t in tenders]
