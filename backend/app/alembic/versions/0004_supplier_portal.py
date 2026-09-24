"""supplier portal: tender publishing, offers, documents, messages, auth tokens

Revision ID: 0004_supplier_portal
Revises: 0003_supplier_portal_base
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0004_supplier_portal"
down_revision: Union[str, None] = "0003_supplier_portal_base"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models, so a
    # fresh database already has all of this.
    op.execute("ALTER TABLE tenders ADD COLUMN IF NOT EXISTS published_to_portal BOOLEAN NOT NULL DEFAULT false")
    op.execute("ALTER TABLE tenders ADD COLUMN IF NOT EXISTS portal_title VARCHAR(300)")
    op.execute("ALTER TABLE tenders ADD COLUMN IF NOT EXISTS portal_intro TEXT")
    op.execute("ALTER TABLE tenders ADD COLUMN IF NOT EXISTS portal_deadline TIMESTAMP")
    op.execute("ALTER TABLE tender_items ADD COLUMN IF NOT EXISTS specification TEXT")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS supplier_offers (
            id UUID PRIMARY KEY,
            tender_item_id UUID NOT NULL REFERENCES tender_items(id) ON DELETE CASCADE,
            supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
            created_by UUID REFERENCES users(id) ON DELETE SET NULL,
            manufacturer_name VARCHAR(500),
            manufacturer_country VARCHAR(100),
            unit_price NUMERIC(15, 4),
            tt_unit_price NUMERIC(15, 4),
            currency VARCHAR(10),
            price_unit VARCHAR(50),
            lead_time VARCHAR(200),
            validity_date DATE,
            remarks TEXT,
            status VARCHAR(30) NOT NULL DEFAULT 'draft',
            submitted_at TIMESTAMP,
            decided_at TIMESTAMP,
            decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
            decision_note TEXT,
            created_at TIMESTAMP NOT NULL DEFAULT now(),
            updated_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_supplier_offers_tender_item_id ON supplier_offers (tender_item_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_supplier_offers_supplier_id ON supplier_offers (supplier_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_supplier_offers_status ON supplier_offers (status)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS offer_documents (
            id UUID PRIMARY KEY,
            offer_id UUID NOT NULL REFERENCES supplier_offers(id) ON DELETE CASCADE,
            doc_type VARCHAR(20) NOT NULL,
            stage INTEGER NOT NULL DEFAULT 1,
            storage_key VARCHAR(500) NOT NULL,
            original_name VARCHAR(500),
            content_type VARCHAR(100),
            size_bytes INTEGER,
            sha256 VARCHAR(64),
            version INTEGER NOT NULL DEFAULT 1,
            is_current BOOLEAN NOT NULL DEFAULT true,
            uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
            uploaded_at TIMESTAMP NOT NULL DEFAULT now(),
            review_status VARCHAR(30) NOT NULL DEFAULT 'pending',
            review_note TEXT
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_offer_documents_offer_id ON offer_documents (offer_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS offer_messages (
            id UUID PRIMARY KEY,
            offer_id UUID NOT NULL REFERENCES supplier_offers(id) ON DELETE CASCADE,
            author_id UUID REFERENCES users(id) ON DELETE SET NULL,
            author_side VARCHAR(10) NOT NULL,
            kind VARCHAR(10) NOT NULL DEFAULT 'message',
            body TEXT NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_offer_messages_offer_id ON offer_messages (offer_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS auth_tokens (
            id UUID PRIMARY KEY,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            purpose VARCHAR(20) NOT NULL,
            token_hash VARCHAR(64) NOT NULL UNIQUE,
            expires_at TIMESTAMP NOT NULL,
            used_at TIMESTAMP,
            created_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_auth_tokens_user_id ON auth_tokens (user_id)")


def downgrade() -> None:
    for table in ("auth_tokens", "offer_messages", "offer_documents", "supplier_offers"):
        op.execute(f"DROP TABLE IF EXISTS {table}")
    op.execute("ALTER TABLE tender_items DROP COLUMN IF EXISTS specification")
    for col in ("portal_deadline", "portal_intro", "portal_title", "published_to_portal"):
        op.execute(f"ALTER TABLE tenders DROP COLUMN IF EXISTS {col}")
