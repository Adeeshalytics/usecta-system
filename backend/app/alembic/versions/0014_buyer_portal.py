"""Buyer portal: buyers, buyer_requests, buyer_request_items, buyer_files; users.buyer_id

Revision ID: 0014_buyer_portal
Revises: 0013_price_usd_base
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0014_buyer_portal"
down_revision: Union[str, None] = "0013_price_usd_base"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS buyers (
            id UUID PRIMARY KEY,
            name VARCHAR(500) NOT NULL,
            contact_person VARCHAR(200),
            email VARCHAR(200),
            phone VARCHAR(50),
            country VARCHAR(100),
            status VARCHAR(20) NOT NULL DEFAULT 'active',
            created_at TIMESTAMP NOT NULL DEFAULT now(),
            updated_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_buyers_name ON buyers (name)")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS buyer_id UUID REFERENCES buyers(id) ON DELETE CASCADE")
    op.execute("CREATE INDEX IF NOT EXISTS ix_users_buyer_id ON users (buyer_id)")
    op.execute("CREATE SEQUENCE IF NOT EXISTS buyer_request_number_seq")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS buyer_requests (
            id UUID PRIMARY KEY,
            number INTEGER NOT NULL UNIQUE DEFAULT nextval('buyer_request_number_seq'),
            buyer_id UUID NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
            created_by UUID REFERENCES users(id) ON DELETE SET NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'new',
            payment_terms VARCHAR(20),
            payment_terms_other VARCHAR(300),
            documents_required JSONB NOT NULL DEFAULT '[]'::jsonb,
            documents_other VARCHAR(500),
            notes TEXT,
            quote_valid_until DATE,
            quote_notes TEXT,
            quoted_at TIMESTAMP,
            accepted_at TIMESTAMP,
            closed_at TIMESTAMP,
            created_at TIMESTAMP NOT NULL DEFAULT now(),
            updated_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_buyer_requests_buyer_id ON buyer_requests (buyer_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_buyer_requests_status ON buyer_requests (status)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS buyer_request_items (
            id UUID PRIMARY KEY,
            request_id UUID NOT NULL REFERENCES buyer_requests(id) ON DELETE CASCADE,
            line_no INTEGER NOT NULL DEFAULT 1,
            item_name VARCHAR(500) NOT NULL,
            quantity NUMERIC(15, 4),
            unit VARCHAR(20) DEFAULT 'kg',
            target_price NUMERIC(15, 4),
            specification TEXT,
            item_id UUID REFERENCES items(id) ON DELETE SET NULL,
            our_price NUMERIC(15, 4),
            lead_time VARCHAR(200),
            quote_note TEXT
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_buyer_request_items_request_id ON buyer_request_items (request_id)")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS buyer_files (
            id UUID PRIMARY KEY,
            request_id UUID NOT NULL REFERENCES buyer_requests(id) ON DELETE CASCADE,
            request_item_id UUID REFERENCES buyer_request_items(id) ON DELETE SET NULL,
            kind VARCHAR(10) NOT NULL,
            doc_type VARCHAR(20),
            storage_key VARCHAR(500) NOT NULL,
            original_name VARCHAR(500),
            content_type VARCHAR(100),
            size_bytes INTEGER,
            uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
            uploaded_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_buyer_files_request_id ON buyer_files (request_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS buyer_files")
    op.execute("DROP TABLE IF EXISTS buyer_request_items")
    op.execute("DROP TABLE IF EXISTS buyer_requests")
    op.execute("DROP SEQUENCE IF EXISTS buyer_request_number_seq")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS buyer_id")
    op.execute("DROP TABLE IF EXISTS buyers")
