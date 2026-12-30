"""The Ask assistant's look-ups: recorded figures, exactly as stored."""
import uuid
from datetime import date, datetime

import pytest
from sqlalchemy.exc import InternalError

from app.database import SessionLocal
from app.models.item import Item, ItemAlias
from app.models.manufacturer import Manufacturer
from app.models.portal import SupplierOffer
from app.models.price import ExchangeRate, HistoricalPrice, LocalAgent, TenderItem, TraderQuote
from app.models.supplier import Supplier
from app.models.tender import Tender
from app.models.trade import TradeImport, TradeSourceRow
from app.models.trader import Trader
from app.services.assistant_lookups import Lookups

NR = "not recorded"


@pytest.fixture
def env():
    """ZQT 7/2091: closed, bids only. ZQT 8/2091: open, items only."""
    db = SessionLocal()
    tag = uuid.uuid4().hex[:6]
    item = Item(canonical_name=f"_Test Zyxolone {tag}")
    twin = Item(canonical_name=f"_Test Zyxone {tag}")
    old = Tender(reference="ZQT/07/2091", status="closed", closing_date=datetime(2091, 3, 5))
    new = Tender(reference="ZQT/08/2091", status="active", closing_date=datetime(2091, 11, 3, 10, 0))
    mfr = Manufacturer(name=f"_Test Works {tag}")
    agent = LocalAgent(name=f"_Test Agent {tag}")
    trader = Trader(company_name=f"_Test Trader {tag}")
    supplier = Supplier(name=f"_Test Supplier {tag}")
    rate = ExchangeRate(from_currency="USD", to_currency="LKR", rate=999, rate_date=date(2099, 2, 2), source="_test")
    db.add_all([item, twin, old, new, mfr, agent, trader, supplier, rate])
    db.flush()

    def bid(it, name, price, **kw):
        db.add(HistoricalPrice(tender_id=old.id, item_id=it.id, raw_item_name=name, unit_price=price, currency="USD",
                               unit_price_lkr=price * 305, unit_price_usd=price, **kw))

    bid(item, "Zyxolone BP 2024 / BP 2025", 85.26, manufacturer_id=mfr.id, local_agent_id=agent.id)
    bid(item, "Zyxolone BP 2024 / BP 2025", 90.1, trader_id=trader.id)
    bid(twin, "Zyxone USP 47", 12.5)
    bid(twin, "Zyxone USP 47", 12.5, trader_id=trader.id)
    ti = TenderItem(tender_id=new.id, item_id=item.id, item_number=1, raw_item_name="Zyxolone BP (tender wording)",
                    quantity=300, unit="kg")
    db.add(ti)
    db.flush()
    db.add(TraderQuote(tender_item_id=ti.id, trader_id=trader.id, unit_price=80, currency="USD"))
    db.add(SupplierOffer(tender_item_id=ti.id, supplier_id=supplier.id, unit_price=70, currency="USD", status="draft"))
    db.add(SupplierOffer(tender_item_id=ti.id, supplier_id=supplier.id, unit_price=75, currency="USD",
                         status="submitted", manufacturer_name="Made Up Labs"))
    for digest, row in ((f"a{tag}", 1), (f"b{tag}", 1)):  # one shipment, present in two files
        db.add(TradeImport(digest=digest, filename="t.xlsx"))
        db.flush()
        db.add(TradeSourceRow(import_digest=digest, row_number=row, record_key=f"k{tag}", fields={
            "date": "2091-01-02", "product": f"ZYXOLONE POWDER {tag}", "buyer": "Some Buyer", "supplier": "Some Seller",
            "quantity": "25", "unit": "KGS", "rate_usd": "61.5", "value_usd": "1537.5", "currency": "USD"}))
    db.commit()
    asking = SessionLocal()
    yield {"look": Lookups(asking), "asking": asking, "mfr": mfr.name, "agent": agent.name, "trader": trader.name
           if hasattr(trader, "name") else trader.company_name, "old": old.id, "new": new.id, "tag": tag}
    asking.close()
    db.rollback()
    db.query(TradeSourceRow).filter(TradeSourceRow.record_key == f"k{tag}").delete()
    db.query(TradeImport).filter(TradeImport.digest.in_([f"a{tag}", f"b{tag}"])).delete()
    for model, ids in ((Tender, [old.id, new.id]), (Item, [item.id, twin.id]), (Manufacturer, [mfr.id]),
                       (LocalAgent, [agent.id]), (Trader, [trader.id]), (Supplier, [supplier.id]),
                       (ExchangeRate, [rate.id])):
        db.query(model).filter(model.id.in_(ids)).delete(synchronize_session=False)
    db.commit()
    db.close()


def test_closing_date_of_a_tender(env):
    r = env["look"].find_tenders("ZQT 8 2091")
    assert [t["tender"] for t in r["rows"]] == ["ZQT/08/2091"]
    assert r["rows"][0]["closing_date"] == "3 November 2091, 10:00"
    assert env["look"].find_tenders("ZQT 7 2091")["rows"][0]["closing_date"] == "5 March 2091"


def test_quantity_of_a_product_in_the_tenders_own_wording(env):
    r = env["look"].tender_items("ZQT 8 2091", "zyxolone")
    assert [(i["item"], i["quantity"]) for i in r["rows"]] == [("Zyxolone BP (tender wording)", "300 kg")]


def test_bid_sheet_items_without_a_quantity_say_so(env):
    r = env["look"].tender_items("ZQT 7 2091", "zyxolone")
    assert [(i["item"], i["quantity"]) for i in r["rows"]] == [("Zyxolone BP 2024 / BP 2025", NR)]


def test_lowest_bid_with_manufacturer_and_agent(env):
    r = env["look"].bid_prices("zyxolone", "ZQT 7 2091")
    assert r["match"] == "exact" and r["products_matched"] == ["Zyxolone BP 2024 / BP 2025"]
    low, second = r["rows"]
    # As quoted in USD: not the stored LKR at the newer rate of 999.
    assert low["quoted_price"] == "USD 85.26" and low["lowest_in_tender"]
    assert (low["manufacturer"], low["local_agent"]) == (env["mfr"], env["agent"])
    assert second["quoted_price"] == "USD 90.10" and not second["lowest_in_tender"]
    assert (second["manufacturer"], second["local_agent"], second["trader"]) == (NR, NR, env["trader"])


def test_tied_lowest_bids_are_both_lowest(env):
    r = env["look"].bid_prices("zyxone", "ZQT 7 2091", lowest_only=True)
    assert [b["quoted_price"] for b in r["rows"]] == ["USD 12.50", "USD 12.50"]


def test_company_filter_keeps_the_true_lowest_flag(env):
    r = env["look"].bid_prices("zyxolone", "ZQT 7 2091", company=env["trader"])
    assert [b["quoted_price"] for b in r["rows"]] == ["USD 90.10"] and not r["rows"][0]["lowest_in_tender"]


def test_unknown_tender_lists_the_known_ones(env):
    r = env["look"].bid_prices("zyxolone", "ZQT 9 2091")
    assert r["rows"] == [] and "not in the portal" in r["note"]
    assert {"ZQT/07/2091", "ZQT/08/2091"} <= set(r["known_tenders"])


def test_similar_name_is_flagged_as_not_exact(env):
    assert env["look"].bid_prices("zyxolon", "ZQT 7 2091")["match"] == "similar name only"


def test_same_item_is_found_under_another_tenders_wording(env):
    db = SessionLocal()
    row = db.query(HistoricalPrice).filter(HistoricalPrice.tender_id == env["old"], HistoricalPrice.unit_price == 90.1).one()
    row.raw_item_name = "Brandolex powder"
    db.add(ItemAlias(item_id=row.item_id, alias="Zyxolone BP 2024 / BP 2025"))
    db.commit()
    db.close()
    r = env["look"].bid_prices("zyxolone", "ZQT 7 2091")
    assert [b["item"] for b in r["rows"]] == ["Zyxolone BP 2024 / BP 2025", "Brandolex powder"]


def test_quotes_and_offers_leave_out_supplier_drafts(env):
    r = env["look"].supplier_quotes("zyxolone", "ZQT 8 2091")
    assert [(q["quoted_price"], q["source"]) for q in r["rows"]] == [
        ("USD 75.00", "Supplier portal offer"), ("USD 80.00", "Workspace quote")]


def test_our_bids(env):
    r = env["look"].our_bids("ZQT 8 2091")
    assert r["rows"][0]["item"] == "Zyxolone BP (tender wording)" and r["rows"][0]["our_bid_price"] == NR
    assert r["rows"][0]["previous_tender_lowest"] == "USD 85.26 (ZQT/07/2091)"


def test_find_company(env):
    r = env["look"].find_companies(env["mfr"])
    assert [(c["name"], c["type"], c["bids_recorded"]) for c in r["rows"]] == [(env["mfr"], "manufacturer", 1)]


def test_shipment_in_two_files_counts_once(env):
    r = env["look"].trade_shipments(product=f"zyxolone {env['tag']}")
    assert r["total_found"] == 1 and r["rows"][0]["unit_rate"] == "USD 61.50"
    assert r["totals"] == {"value_usd": "USD 1,537.50", "quantity": ["25 KGS"]}


def test_table_shows_picked_rows_with_links(env):
    look = env["look"]
    ref = look.bid_prices("zyxolone", "ZQT 7 2091")["rows"][0]["ref"]
    [table] = look.tables([ref, "b999", ref])
    assert table["title"] == "Bid prices" and len(table["rows"]) == 1
    row = dict(zip(table["columns"], table["rows"][0]["cells"]))
    assert row["Quoted price"] == "USD 85.26" and row["Local agent"] == env["agent"]
    assert table["rows"][0]["link"] == f"/tenders/{env['old']}"


def test_lookups_cannot_change_anything(env):
    with pytest.raises(InternalError, match="read-only"):
        env["asking"].query(Tender).filter(Tender.id == env["old"]).update({"notes": "x"})
