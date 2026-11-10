"""Import all models so SQLAlchemy metadata + Alembic autogenerate see them."""
from app.models.supplier import Supplier  # noqa: F401
from app.models.user import User, Notification  # noqa: F401
from app.models.tender import (  # noqa: F401
    Tender,
    BidBond,
    BidSubmission,
    BidSubmissionItem,
)
from app.models.item import Item, ItemAlias  # noqa: F401
from app.models.trade import TradeImport, TradeSourceRow  # noqa: F401
from app.models.manufacturer import Manufacturer  # noqa: F401
from app.models.trader import Trader, TraderManufacturer  # noqa: F401
from app.models.price import (  # noqa: F401
    LocalAgent,
    ExchangeRate,
    HistoricalPrice,
    TenderItem,
    TraderQuote,
    ItemDocument,
)
from app.models.bid import ItemBid  # noqa: F401
from app.models.buyer import Buyer, BuyerFile, BuyerRequest, BuyerRequestItem  # noqa: F401
from app.models.portal import (  # noqa: F401
    AuthToken,
    DocumentRequirement,
    OfferDocument,
    OfferMessage,
    ReferenceDocument,
    SupplierOffer,
)
