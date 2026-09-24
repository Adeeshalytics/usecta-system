"""supplier_offers.supplied_before: supplier says whether this manufacturer is new to USECTA

Revision ID: 0007_supplied_before
Revises: 0006_saq_notifications
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0007_supplied_before"
down_revision: Union[str, None] = "0006_saq_notifications"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE supplier_offers ADD COLUMN IF NOT EXISTS supplied_before BOOLEAN")


def downgrade() -> None:
    op.execute("ALTER TABLE supplier_offers DROP COLUMN IF EXISTS supplied_before")
