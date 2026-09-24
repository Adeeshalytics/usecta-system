"""tender_items: per-item bid security amount and USECTA's bid selection

Revision ID: 0008_item_bid_security
Revises: 0007_supplied_before
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0008_item_bid_security"
down_revision: Union[str, None] = "0007_supplied_before"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE tender_items ADD COLUMN IF NOT EXISTS bid_security_amount NUMERIC(15, 2)")
    op.execute("ALTER TABLE tender_items ADD COLUMN IF NOT EXISTS bid_bond_selected BOOLEAN NOT NULL DEFAULT false")


def downgrade() -> None:
    op.execute("ALTER TABLE tender_items DROP COLUMN IF EXISTS bid_bond_selected")
    op.execute("ALTER TABLE tender_items DROP COLUMN IF EXISTS bid_security_amount")
