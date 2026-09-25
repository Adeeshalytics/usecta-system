"""Delete a tender permanently, with everything that belongs to it.

The database removes the rows (ON DELETE CASCADE from tenders / tender_items):
items, SPMC historical prices, trader quotes, supplier offers with their
documents and messages, document requirements, reference files, bid bonds,
submissions and My Bids pricing. This module also removes what the database
can't: uploaded files on disk, notifications pointing at the tender or its
offers, and the price benchmarks (refreshed). Companies and Item Master
entries are kept: other tenders use them too.
"""
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.bid import ItemBid
from app.models.portal import OfferDocument, ReferenceDocument, SupplierOffer
from app.models.price import HistoricalPrice, ItemDocument, TenderItem, TraderQuote
from app.models.tender import BidBond, Tender
from app.models.user import Notification
from app.services import storage
from app.services.analytics_refresh import refresh_item_price_stats


def _count(db: Session, model, *where) -> int:
    return db.query(func.count(model.id)).filter(*where).scalar()


def summary(db: Session, tender: Tender) -> dict[str, int]:
    items = db.query(TenderItem.id).filter(TenderItem.tender_id == tender.id)
    offers = db.query(SupplierOffer.id).filter(SupplierOffer.tender_item_id.in_(items))
    return {
        "items": _count(db, TenderItem, TenderItem.tender_id == tender.id),
        "historical_prices": _count(db, HistoricalPrice, HistoricalPrice.tender_id == tender.id),
        "trader_quotes": _count(db, TraderQuote, TraderQuote.tender_item_id.in_(items)),
        "supplier_offers": _count(db, SupplierOffer, SupplierOffer.tender_item_id.in_(items)),
        "supplier_documents": _count(db, OfferDocument, OfferDocument.offer_id.in_(offers)),
        "reference_files": _count(db, ReferenceDocument, ReferenceDocument.tender_id == tender.id),
        "bid_bonds": _count(db, TenderItem, TenderItem.tender_id == tender.id,
                            TenderItem.bid_security_amount.isnot(None))
        + _count(db, BidBond, BidBond.tender_id == tender.id),
        "priced_bids": _count(db, ItemBid, ItemBid.tender_item_id.in_(items)),
    }


def delete(db: Session, tender: Tender) -> dict[str, int]:
    counts = summary(db, tender)
    items = db.query(TenderItem.id).filter(TenderItem.tender_id == tender.id)
    offer_ids = [o.id for o in db.query(SupplierOffer.id).filter(SupplierOffer.tender_item_id.in_(items))]

    # Files to remove once the rows are gone.
    keys = [k for (k,) in db.query(OfferDocument.storage_key).filter(OfferDocument.offer_id.in_(offer_ids))] if offer_ids else []
    keys += [k for (k,) in db.query(ReferenceDocument.storage_key).filter(ReferenceDocument.tender_id == tender.id)]
    keys += [k for (k,) in db.query(ItemDocument.file_path).filter(
        ItemDocument.tender_item_id.in_(items), ItemDocument.file_path.isnot(None))]

    # Notifications about the tender or its offers (staff and suppliers).
    links = [f"/supplier/offers/{i}" for i in offer_ids] + [f"/supplier-portal/offers/{i}" for i in offer_ids]
    db.query(Notification).filter(or_(
        Notification.related_tender_id == tender.id, Notification.link.in_(links) if links else False,
    )).delete(synchronize_session=False)

    db.query(Tender).filter(Tender.id == tender.id).delete(synchronize_session=False)
    db.commit()

    for k in keys:
        try:
            storage.delete(k)
        except Exception:  # a missing / odd file must not undo a completed delete
            pass
    if counts["historical_prices"]:
        refresh_item_price_stats(db)  # benchmarks no longer include this tender's prices
    return counts
