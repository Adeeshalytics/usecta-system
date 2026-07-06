"""Import all models so SQLAlchemy metadata + Alembic autogenerate see them."""
from app.models.user import User, Notification  # noqa: F401
from app.models.tender import (  # noqa: F401
    Tender,
    BidBond,
    BidSubmission,
    BidSubmissionItem,
)
from app.models.item import Item, ItemAlias  # noqa: F401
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
