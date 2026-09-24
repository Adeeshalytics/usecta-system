"""supplier portal stage 2: per-tender document requirements

Revision ID: 0005_stage2_documents
Revises: 0004_supplier_portal
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0005_stage2_documents"
down_revision: Union[str, None] = "0004_supplier_portal"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS document_requirements (
            id UUID PRIMARY KEY,
            tender_id UUID NOT NULL REFERENCES tenders(id) ON DELETE CASCADE,
            doc_type VARCHAR(20) NOT NULL,
            label VARCHAR(300) NOT NULL,
            required BOOLEAN NOT NULL DEFAULT true,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_document_requirements_tender_id ON document_requirements (tender_id)")
    op.execute(
        "ALTER TABLE offer_documents ADD COLUMN IF NOT EXISTS requirement_id UUID "
        "REFERENCES document_requirements(id) ON DELETE SET NULL"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_offer_documents_requirement_id ON offer_documents (requirement_id)")


def downgrade() -> None:
    op.execute("ALTER TABLE offer_documents DROP COLUMN IF EXISTS requirement_id")
    op.execute("DROP TABLE IF EXISTS document_requirements")
