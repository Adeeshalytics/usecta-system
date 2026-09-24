"""supplier portal foundation: suppliers table + user status/supplier link

Revision ID: 0003_supplier_portal_base
Revises: 0002_tt_unit_price
Create Date: 2026-09-24

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0003_supplier_portal_base"
down_revision: Union[str, None] = "0002_tt_unit_price"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # IF NOT EXISTS throughout: 0001 builds tables from the current models, so a
    # fresh database already has all of this.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS suppliers (
            id UUID PRIMARY KEY,
            name VARCHAR(500) NOT NULL,
            business_type VARCHAR(20),
            country VARCHAR(100),
            address TEXT,
            contact_person VARCHAR(200),
            email VARCHAR(200),
            phone VARCHAR(50),
            website VARCHAR(500),
            status VARCHAR(20) NOT NULL DEFAULT 'active',
            trader_id UUID REFERENCES traders(id) ON DELETE SET NULL,
            created_at TIMESTAMP NOT NULL DEFAULT now(),
            updated_at TIMESTAMP NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_suppliers_name ON suppliers (name)")
    # Existing accounts are USECTA staff: active and already trusted.
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true")
    op.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true")
    op.execute("ALTER TABLE users ALTER COLUMN email_verified SET DEFAULT false")
    op.execute(
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS supplier_id UUID "
        "REFERENCES suppliers(id) ON DELETE CASCADE"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_users_supplier_id ON users (supplier_id)")


def downgrade() -> None:
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS supplier_id")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS email_verified")
    op.execute("ALTER TABLE users DROP COLUMN IF EXISTS is_active")
    op.execute("DROP TABLE IF EXISTS suppliers")
