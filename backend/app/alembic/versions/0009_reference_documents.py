"""reference_documents: tender reference files and the shared sample library

Revision ID: 0009_reference_documents
Revises: 0008_item_bid_security
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0009_reference_documents"
down_revision: Union[str, None] = "0008_item_bid_security"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS reference_documents (
            id UUID PRIMARY KEY,
            kind VARCHAR(10) NOT NULL,
            tender_id UUID REFERENCES tenders(id) ON DELETE CASCADE,
            doc_type VARCHAR(20),
            title VARCHAR(300) NOT NULL,
            storage_key VARCHAR(500) NOT NULL,
            original_name VARCHAR(500),
            content_type VARCHAR(100),
            size_bytes INTEGER,
            uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
            uploaded_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_reference_documents_kind ON reference_documents (kind)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_reference_documents_tender_id ON reference_documents (tender_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS reference_documents")
