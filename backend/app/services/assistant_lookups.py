"""Read-only look-ups behind the Ask assistant.

Each look-up returns plain, already formatted values plus a "ref" per row.
The assistant names the refs that support its answer and tables() shows those
rows, so the figures on screen come from the database, not from the AI.

Prices are shown as quoted; ranking uses the stored USD (the base currency).
"""
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.models.item import Item, ItemAlias
from app.models.manufacturer import Manufacturer
from app.models.portal import SupplierOffer
from app.models.price import HistoricalPrice, LocalAgent, TenderItem, TraderQuote
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.trade import TradeSourceRow
from app.models.trader import Trader
from app.services.assistant_match import match_names, match_references
from app.services.bids import build_sheet

NOT_RECORDED = "not recorded"
# Stand-ins used in the imported bid-opening sheets.
_PLACEHOLDERS = {"(agent n/a)": NOT_RECORDED, "(mfr n/a)": NOT_RECORDED,
                 "(direct)": "direct (no local agent)", "(couldn't hear)": "not heard at the bid opening"}
MAX_ROWS = 60

# kind -> (table title, [(column heading, row field)])
_TABLES = {
    "t": ("Tenders", [("Tender", "tender"), ("Status", "status"), ("Closing date", "closing_date"),
                      ("Items", "items_listed")]),
    "i": ("Tender items", [("Tender", "tender"), ("Item", "item"), ("Quantity", "quantity")]),
    "b": ("Bid prices", [("Tender", "tender"), ("Item", "item"), ("Quoted price", "quoted_price"),
                         ("Manufacturer", "manufacturer"), ("Local agent", "local_agent"), ("Trader", "trader")]),
    "q": ("Quotes and offers", [("Tender", "tender"), ("Item", "item"), ("Quoted price", "quoted_price"),
                                ("Supplier", "supplier"), ("Manufacturer", "manufacturer"), ("Source", "source")]),
    "o": ("Our bids", [("Tender", "tender"), ("Item", "item"), ("Supplier price", "supplier_price"),
                       ("Mark-up", "markup"), ("Our bid", "our_bid_price"),
                       ("Previous lowest", "previous_tender_lowest")]),
    "c": ("Companies", [("Company", "name"), ("Type", "type"), ("Country", "country"),
                        ("Bids recorded", "bids_recorded"), ("Contact", "contact_person"), ("Email", "email"),
                        ("Phone", "phone")]),
    "s": ("Shipments", [("Date", "date"), ("Product", "product"), ("Buyer", "buyer"), ("Supplier", "supplier"),
                        ("Quantity", "quantity"), ("Unit rate", "unit_rate")]),
}


def _text(value) -> str:
    value = str(value).strip() if value is not None else ""
    return _PLACEHOLDERS.get(value.lower(), value) or NOT_RECORDED


def _number(value) -> str:
    out = f"{Decimal(str(value)):,.4f}".rstrip("0").rstrip(".")
    return out


def _money(value, currency: str | None) -> str:
    if value is None:
        return NOT_RECORDED
    whole, _, decimals = f"{Decimal(str(value)):,.4f}".partition(".")
    return f"{currency or '(currency not recorded)'} {whole}.{decimals.rstrip('0').ljust(2, '0')}"


def _quantity(value, unit: str | None) -> str:
    if value is None:
        return NOT_RECORDED
    return f"{_number(value)} {unit or '(unit not recorded)'}"


def _date(value) -> str:
    if value is None:
        return NOT_RECORDED
    out = f"{value.day} {value:%B %Y}"
    if isinstance(value, datetime) and (value.hour or value.minute):
        out += f", {value:%H:%M}"
    return out


def _limit(n: int) -> int:
    return max(1, min(int(n), MAX_ROWS))


class Lookups:
    def __init__(self, db: Session):
        self.db = db
        self._shown: dict[str, tuple[dict, str]] = {}  # ref -> (row, link)
        # The database itself refuses changes for the rest of this transaction.
        db.execute(text("SET TRANSACTION READ ONLY"))

    # ------------------------------------------------------------ helpers
    def _row(self, kind: str, link: str, **fields) -> dict:
        ref = f"{kind}{sum(r.startswith(kind) for r in self._shown) + 1}"
        self._shown[ref] = (fields, link)
        return {"ref": ref, **fields}

    def tables(self, refs: list[str]) -> list[dict]:
        """The chosen rows, grouped into one table per kind. Unknown refs are ignored."""
        groups: dict[str, list] = {}
        for ref in dict.fromkeys(refs):
            if ref in self._shown:
                groups.setdefault(ref[0], []).append(self._shown[ref])
        return [{
            "title": _TABLES[kind][0],
            "columns": [heading for heading, _ in _TABLES[kind][1]],
            "rows": [{"cells": [str(row[field]) for _, field in _TABLES[kind][1]], "link": link}
                     for row, link in rows],
        } for kind, rows in groups.items()]

    def _tenders(self, reference: str) -> tuple[list[Tender], dict | None]:
        """(matching tenders, None) or ([], what to answer when there is none)."""
        tenders = self.db.query(Tender).order_by(Tender.closing_date.desc().nullslast(), Tender.reference).all()
        if not reference.strip():
            return tenders, None
        keys = set(match_references(reference, [(t.id, t.reference, f"{t.authority or ''} {t.title or ''}")
                                                for t in tenders]))
        if keys:
            return [t for t in tenders if t.id in keys], None
        return [], {"rows": [], "note": f"Tender '{reference}' is not in the portal.",
                    "known_tenders": [t.reference for t in tenders[:40]]}

    def _master_names(self, item_ids: set) -> dict:
        """Item Master names and aliases, used for finding only (never shown)."""
        names = defaultdict(list)
        if item_ids:
            for i, name in self.db.query(Item.id, Item.canonical_name).filter(Item.id.in_(item_ids)):
                names[i].append(name)
            for i, alias in self.db.query(ItemAlias.item_id, ItemAlias.alias).filter(ItemAlias.item_id.in_(item_ids)):
                names[i].append(alias)
        return names

    def _match_product(self, product: str, rows: list) -> tuple[list, dict]:
        """rows: objects with item_id and raw_item_name. Keeps those that fit."""
        if not product.strip():
            return rows, {}
        master = self._master_names({r.item_id for r in rows if r.item_id})
        names = {(r.item_id, r.raw_item_name): [r.raw_item_name, *master.get(r.item_id, [])] for r in rows}
        keys, exact = match_names(product, names)
        found = [r for r in rows if (r.item_id, r.raw_item_name) in keys]
        info = {"products_matched": sorted({r.raw_item_name for r in found if r.raw_item_name}),
                "match": "exact" if exact else "similar name only" if found else "none"}
        return found, info

    def _names(self, model, column, ids: set) -> dict:
        ids = {i for i in ids if i}
        return dict(self.db.query(model.id, column).filter(model.id.in_(ids)).all()) if ids else {}

    # ------------------------------------------------------------ look-ups
    def find_tenders(self, reference: str = "", status: str = "") -> dict:
        tenders, missing = self._tenders(reference)
        if missing:
            return missing
        if status:
            tenders = [t for t in tenders if t.status == status.strip().lower()]
        ids = [t.id for t in tenders]
        items = dict(self.db.query(TenderItem.tender_id, func.count()).filter(TenderItem.tender_id.in_(ids))
                     .group_by(TenderItem.tender_id).all())
        bids = dict(self.db.query(HistoricalPrice.tender_id, func.count()).filter(HistoricalPrice.tender_id.in_(ids))
                    .group_by(HistoricalPrice.tender_id).all())
        return {"total_found": len(tenders), "rows": [self._row(
            "t", f"/tenders/{t.id}", tender=t.reference, type="SPMC" if (t.tender_type or "spmc") == "spmc" else "private",
            authority=_text(t.authority), title=_text(t.title), status=_text(t.status),
            closing_date=_date(t.closing_date), pre_bid_date=_date(t.pre_bid_date),
            submission_address=_text(t.submission_address), items_listed=items.get(t.id, 0),
            bid_prices_recorded=bids.get(t.id, 0)) for t in tenders[:MAX_ROWS]]}

    def tender_items(self, tender: str = "", product: str = "", limit: int = MAX_ROWS) -> dict:
        tenders, missing = self._tenders(tender)
        if missing:
            return missing
        by_id = {t.id: t for t in tenders}
        listed = (self.db.query(TenderItem).filter(TenderItem.tender_id.in_(by_id))
                  .order_by(TenderItem.item_number.asc().nullslast()).all())
        # Older tenders have only a bid-opening sheet, no item list.
        have = {(r.tender_id, r.item_id) for r in listed if r.item_id} | {(r.tender_id, r.raw_item_name) for r in listed}
        from_bids: dict = {}
        for b in self.db.query(HistoricalPrice).filter(HistoricalPrice.tender_id.in_(by_id)):
            if (b.tender_id, b.item_id) in have or (b.tender_id, b.raw_item_name) in have:
                continue
            key = (b.tender_id, b.raw_item_name)
            if key not in from_bids or from_bids[key].quantity is None:
                from_bids[key] = b
        rows, info = self._match_product(product, [*listed, *from_bids.values()])
        order = {t.id: n for n, t in enumerate(tenders)}
        rows.sort(key=lambda r: order[r.tender_id])
        return {**info, "total_found": len(rows), "rows": [self._row(
            "i", f"/tenders/{r.tender_id}", tender=by_id[r.tender_id].reference, item=_text(r.raw_item_name),
            item_number=getattr(r, "item_number", None) or NOT_RECORDED, quantity=_quantity(r.quantity, r.unit),
            bid_bond=_money(getattr(r, "bid_security_amount", None), "LKR"),
            source="tender item list" if isinstance(r, TenderItem) else "bid-opening sheet")
            for r in rows[:_limit(limit)]]}

    def bid_prices(self, product: str = "", tender: str = "", company: str = "", lowest_only: bool = False,
                   limit: int = 30) -> dict:
        tenders, missing = self._tenders(tender)
        if missing:
            return missing
        by_id = {t.id: t for t in tenders}
        rows, info = self._match_product(
            product, self.db.query(HistoricalPrice).filter(HistoricalPrice.tender_id.in_(by_id)).all())
        makers = self._names(Manufacturer, Manufacturer.name, {r.manufacturer_id for r in rows})
        agents = self._names(LocalAgent, LocalAgent.name, {r.local_agent_id for r in rows})
        traders = self._names(Trader, Trader.company_name, {r.trader_id for r in rows})

        def parties(r) -> tuple:
            return (makers.get(r.manufacturer_id) or r.manufacturer_raw, agents.get(r.local_agent_id) or r.local_agent_raw,
                    traders.get(r.trader_id) or r.trader_raw)

        lowest: dict = {}
        for r in rows:
            if r.unit_price_usd is not None:
                key = (r.tender_id, r.item_id or r.raw_item_name)
                lowest[key] = min(lowest.get(key, r.unit_price_usd), r.unit_price_usd)

        def is_lowest(r) -> bool:
            return r.unit_price_usd is not None and r.unit_price_usd == lowest[(r.tender_id, r.item_id or r.raw_item_name)]

        if company.strip():
            names = {n: [n] for r in rows for n in parties(r) if n}
            keep, exact = match_names(company, names)
            rows = [r for r in rows if keep & set(parties(r))]
            info["companies_matched"] = sorted(keep)
            info["company_match"] = "exact" if exact else "similar name only" if keep else "none"
        if lowest_only:
            rows = [r for r in rows if is_lowest(r)]
        rows.sort(key=lambda r: (r.unit_price_usd is None, r.unit_price_usd or 0, by_id[r.tender_id].reference))
        out = []
        for r in rows[:_limit(limit)]:
            maker, agent, trader = parties(r)
            out.append(self._row(
                "b", f"/tenders/{r.tender_id}", tender=by_id[r.tender_id].reference, item=_text(r.raw_item_name),
                quoted_price=_money(r.unit_price, r.currency), price_in_usd=_money(r.unit_price_usd, "USD"),
                tt_price=_money(r.tt_unit_price, r.currency), lowest_in_tender=is_lowest(r),
                manufacturer=_text(maker), local_agent=_text(agent), trader=_text(trader),
                quantity=_quantity(r.quantity, r.unit), notes=_text(r.notes)))
        return {**info, "order": "lowest USD price first", "total_found": len(rows), "rows": out}

    def supplier_quotes(self, product: str = "", tender: str = "", company: str = "", limit: int = 30) -> dict:
        tenders, missing = self._tenders(tender)
        if missing:
            return missing
        by_id = {t.id: t for t in tenders}
        items, info = self._match_product(
            product, self.db.query(TenderItem).filter(TenderItem.tender_id.in_(by_id)).all())
        item = {i.id: i for i in items}
        found = []
        for q, name in (self.db.query(TraderQuote, Trader.company_name).outerjoin(Trader, Trader.id == TraderQuote.trader_id)
                        .filter(TraderQuote.tender_item_id.in_(item))):
            found.append((q, name, None, "Workspace quote", f"/tenders/{item[q.tender_item_id].tender_id}/workspace",
                          "selected" if q.selected else "not selected", q.valid_until))
        # Drafts are private to the supplier until submitted.
        for o, name in (self.db.query(SupplierOffer, Supplier.name).join(Supplier, Supplier.id == SupplierOffer.supplier_id)
                        .filter(SupplierOffer.tender_item_id.in_(item), SupplierOffer.status != "draft")):
            found.append((o, name, o.manufacturer_name, "Supplier portal offer", f"/supplier-portal/offers/{o.id}",
                          o.status.replace("_", " "), o.validity_date))
        if company.strip():
            keep, _ = match_names(company, {n: [n] for f in found for n in f[1:3] if n})
            found = [f for f in found if keep & {f[1], f[2]}]
        found.sort(key=lambda f: (f[0].currency or "USD", f[0].unit_price is None, f[0].unit_price or 0))
        return {**info, "order": "lowest price first within each currency", "total_found": len(found), "rows": [self._row(
            "q", link, tender=by_id[item[p.tender_item_id].tender_id].reference,
            item=_text(item[p.tender_item_id].raw_item_name), quoted_price=_money(p.unit_price, p.currency),
            supplier=_text(name), manufacturer=_text(maker), source=source, status=status, valid_until=_date(valid))
            for p, name, maker, source, link, status, valid in found[:_limit(limit)]]}

    def our_bids(self, tender: str, product: str = "") -> dict:
        tenders, missing = self._tenders(tender)
        if missing:
            return missing
        if len(tenders) > 3:
            return {"rows": [], "note": "Name one tender.", "known_tenders": [t.reference for t in tenders[:40]]}
        rows, totals = [], {}
        for t in tenders:
            sheet = build_sheet(self.db, t)
            keep, _ = match_names(product, {r.tender_item_id: [r.item_name] for r in sheet.rows})
            totals[t.reference] = {"items": sheet.totals.items, "items_priced": sheet.totals.priced,
                                   "items_bidding_on": sheet.totals.bidding,
                                   "commission_on_items_bidding": _money(sheet.totals.commission_lkr, "LKR"),
                                   "bid_bonds_on_items_bidding": _money(sheet.totals.bid_bond_lkr, "LKR")}
            for r in sheet.rows:
                if product.strip() and r.tender_item_id not in keep:
                    continue
                prev = r.previous_lowest
                rows.append(self._row(
                    "o", f"/bids/{t.id}", tender=t.reference, item=r.item_name, quantity=_quantity(r.quantity, r.unit),
                    bidding="yes" if r.bidding else "no", supplier=_text(r.supplier_name),
                    supplier_price=_money(r.supplier_price, r.currency),
                    markup=f"{_number(r.margin_pct)}%" if r.margin_pct is not None else NOT_RECORDED,
                    our_bid_price=_money(r.bid_price, r.currency),
                    previous_tender_lowest=f"{_money(prev.price, prev.currency)} ({prev.tender_reference})" if prev
                    else NOT_RECORDED,
                    commission=_money(r.commission_lkr, "LKR"), bid_bond=_money(r.bid_bond_lkr, "LKR")))
        return {"totals": totals, "total_found": len(rows), "rows": rows[:MAX_ROWS]}

    def find_companies(self, name: str) -> dict:
        kinds = (("manufacturer", Manufacturer, Manufacturer.name, HistoricalPrice.manufacturer_id),
                 ("agent", LocalAgent, LocalAgent.name, HistoricalPrice.local_agent_id),
                 ("trader", Trader, Trader.company_name, HistoricalPrice.trader_id),
                 ("portal supplier", Supplier, Supplier.name, None))
        people = {(kind, c.id): (c, getattr(c, column.key)) for kind, model, column, _ in kinds
                  for c in self.db.query(model)}
        keep, exact = match_names(name, {k: [n] for k, (_, n) in people.items()})
        counts = {kind: Counter(dict(self.db.query(fk, func.count()).filter(fk.isnot(None)).group_by(fk).all()))
                  for kind, _, _, fk in kinds if fk is not None}
        rows = []
        for (kind, cid), (c, company) in people.items():
            if (kind, cid) not in keep:
                continue
            extra = {f: _text(getattr(c, f, None)) for f in ("contact_person", "email", "phone", "website")}
            if kind == "manufacturer":
                extra.update(gmp_status=_text(c.gmp_status), gmp_expiry=_date(c.gmp_expiry))
            rows.append(self._row(
                "c", "/supplier-portal/suppliers" if kind == "portal supplier" else f"/companies/{kind}/{cid}",
                name=company, type="local agent" if kind == "agent" else kind, country=_text(c.country),
                bids_recorded=counts[kind][cid] if kind in counts else "not applicable", **extra))
        return {"match": "exact" if exact else "similar name only" if rows else "none", "total_found": len(rows),
                "rows": rows[:MAX_ROWS]}

    def trade_shipments(self, product: str = "", buyer: str = "", supplier: str = "", date_from: str = "",
                        date_to: str = "", cheapest_first: bool = False, limit: int = 20) -> dict:
        # The same shipment can be in several imported files.
        records = {r.record_key: r.fields for r in self.db.query(TradeSourceRow)}
        rows, info = list(records.values()), {}
        for field, wanted in (("product", product), ("buyer", buyer), ("supplier", supplier)):
            if wanted.strip():
                keep, exact = match_names(wanted, {r[field]: [r[field]] for r in rows if r.get(field)})
                rows = [r for r in rows if r.get(field) in keep]
                info[f"{field}_match"] = "exact" if exact else "similar name only" if keep else "none"
        rows = [r for r in rows if (not date_from or r["date"] >= date_from) and (not date_to or r["date"] <= date_to)]
        if cheapest_first:
            rows.sort(key=lambda r: (r.get("rate_usd") is None, Decimal(r.get("rate_usd") or 0)))
        else:
            rows.sort(key=lambda r: r["date"], reverse=True)
        quantity: dict = defaultdict(Decimal)
        for r in rows:
            if r.get("quantity"):
                quantity[r.get("unit") or "(unit not recorded)"] += Decimal(r["quantity"])
        totals = {"value_usd": _money(sum((Decimal(r["value_usd"]) for r in rows if r.get("value_usd")), Decimal(0)), "USD"),
                  "quantity": [f"{_number(q)} {u}" for u, q in quantity.items()]}
        return {**info, "totals": totals, "total_found": len(rows), "rows": [self._row(
            "s", "/trade-insights", date=_date(date.fromisoformat(r["date"])), product=_text(r.get("product")),
            buyer=_text(r.get("buyer")), supplier=_text(r.get("supplier")),
            quantity=_quantity(r.get("quantity"), r.get("unit")), unit_rate=_money(r.get("rate_usd"), "USD"),
            value=_money(r.get("value_usd"), "USD"), value_basis=_text(r.get("value_basis")),
            origin=_text(r.get("origin"))) for r in rows[:_limit(limit)]]}
