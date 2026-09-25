"""My Bids: item_bids + tenders.default_margin_pct

Revision ID: 0011_item_bids
Revises: 0010_exchange_rate_source
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0011_item_bids"
down_revision: Union[str, None] = "0010_exchange_rate_source"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models.
    op.execute("ALTER TABLE tenders ADD COLUMN IF NOT EXISTS default_margin_pct NUMERIC(6, 2)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS item_bids (
            id UUID PRIMARY KEY,
            tender_item_id UUID NOT NULL UNIQUE REFERENCES tender_items(id) ON DELETE CASCADE,
            source VARCHAR(20),
            supplier_offer_id UUID REFERENCES supplier_offers(id) ON DELETE SET NULL,
            trader_quote_id UUID REFERENCES trader_quotes(id) ON DELETE SET NULL,
            supplier_price NUMERIC(15, 4),
            currency VARCHAR(10),
            supplier_name VARCHAR(500),
            margin_pct NUMERIC(6, 2),
            notes TEXT,
            updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMP NOT NULL DEFAULT now(),
            updated_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_item_bids_tender_item_id ON item_bids (tender_item_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS item_bids")
    op.execute("ALTER TABLE tenders DROP COLUMN IF EXISTS default_margin_pct")
