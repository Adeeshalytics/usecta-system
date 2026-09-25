"""Buyer requests sourced from suppliers: link to the private tender made from them

Revision ID: 0015_buyer_sourcing
Revises: 0014_buyer_portal
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0015_buyer_sourcing"
down_revision: Union[str, None] = "0014_buyer_portal"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE buyer_requests ADD COLUMN IF NOT EXISTS tender_id UUID "
               "REFERENCES tenders(id) ON DELETE SET NULL")
    op.execute("ALTER TABLE buyer_request_items ADD COLUMN IF NOT EXISTS tender_item_id UUID "
               "REFERENCES tender_items(id) ON DELETE SET NULL")


def downgrade() -> None:
    op.execute("ALTER TABLE buyer_request_items DROP COLUMN IF EXISTS tender_item_id")
    op.execute("ALTER TABLE buyer_requests DROP COLUMN IF EXISTS tender_id")
