from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class TradeImport(Base):
    __tablename__ = "trade_imports"

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    filename: Mapped[str] = mapped_column(String(255))
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TradeSourceRow(Base):
    __tablename__ = "trade_source_rows"

    import_digest: Mapped[str] = mapped_column(ForeignKey("trade_imports.digest"), primary_key=True)
    row_number: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    record_key: Mapped[str] = mapped_column(String(80), index=True)
    fields: Mapped[dict] = mapped_column(JSON)
