"""historical_prices.tt_unit_price: optional TT price alongside the default L/C price

Revision ID: 0002_tt_unit_price
Revises: 0001_initial
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0002_tt_unit_price"
down_revision: Union[str, None] = "0001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS: 0001 builds tables from the current models, so a fresh
    # database already has this column.
    op.execute(
        "ALTER TABLE historical_prices ADD COLUMN IF NOT EXISTS tt_unit_price NUMERIC(15, 4)"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE historical_prices DROP COLUMN IF EXISTS tt_unit_price")
