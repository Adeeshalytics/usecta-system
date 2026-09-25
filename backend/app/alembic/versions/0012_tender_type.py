"""tenders.tender_type: spmc / private

Revision ID: 0012_tender_type
Revises: 0011_item_bids
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0012_tender_type"
down_revision: Union[str, None] = "0011_item_bids"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Every tender so far is an SPMC tender.
    op.execute("ALTER TABLE tenders ADD COLUMN IF NOT EXISTS tender_type VARCHAR(10) NOT NULL DEFAULT 'spmc'")


def downgrade() -> None:
    op.execute("ALTER TABLE tenders DROP COLUMN IF EXISTS tender_type")
