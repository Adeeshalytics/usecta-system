"""SAQ-aware stage-2 documents; in-portal notifications for suppliers

Revision ID: 0006_saq_notifications
Revises: 0005_stage2_documents
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0006_saq_notifications"
down_revision: Union[str, None] = "0005_stage2_documents"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models.
    op.execute("ALTER TABLE document_requirements ADD COLUMN IF NOT EXISTS saq_part BOOLEAN NOT NULL DEFAULT false")
    op.execute("ALTER TABLE document_requirements ADD COLUMN IF NOT EXISTS trader_only BOOLEAN NOT NULL DEFAULT false")
    op.execute("ALTER TABLE supplier_offers ADD COLUMN IF NOT EXISTS saq_required BOOLEAN NOT NULL DEFAULT false")
    op.execute("ALTER TABLE supplier_offers ADD COLUMN IF NOT EXISTS saq_covered JSONB NOT NULL DEFAULT '[]'::jsonb")
    op.execute("ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link VARCHAR(500)")


def downgrade() -> None:
    op.execute("ALTER TABLE notifications DROP COLUMN IF EXISTS link")
    op.execute("ALTER TABLE supplier_offers DROP COLUMN IF EXISTS saq_covered")
    op.execute("ALTER TABLE supplier_offers DROP COLUMN IF EXISTS saq_required")
    op.execute("ALTER TABLE document_requirements DROP COLUMN IF EXISTS trader_only")
    op.execute("ALTER TABLE document_requirements DROP COLUMN IF EXISTS saq_part")
