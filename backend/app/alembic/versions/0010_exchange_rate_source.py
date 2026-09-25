"""exchange_rates: source column + one rate per currency pair per day

Revision ID: 0010_exchange_rate_source
Revises: 0009_reference_documents
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0010_exchange_rate_source"
down_revision: Union[str, None] = "0009_reference_documents"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE exchange_rates ADD COLUMN IF NOT EXISTS source VARCHAR(100)")
    op.execute("UPDATE exchange_rates SET source = 'manual' WHERE source IS NULL")
    # Keep the most recently entered rate where one day has several.
    op.execute(
        """
        DELETE FROM exchange_rates a USING exchange_rates b
        WHERE a.from_currency = b.from_currency AND a.to_currency = b.to_currency
          AND a.rate_date = b.rate_date
          AND (a.created_at, a.id::text) < (b.created_at, b.id::text)
        """
    )
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_exchange_rates_pair_date "
        "ON exchange_rates (from_currency, to_currency, rate_date)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_exchange_rates_pair_date")
    op.execute("ALTER TABLE exchange_rates DROP COLUMN IF EXISTS source")
