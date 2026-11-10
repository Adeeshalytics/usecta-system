"""Store shipment imports and source rows.

Revision ID: 0016_trade_insights
Revises: 0015_buyer_sourcing
"""

import sqlalchemy as sa
from alembic import op

revision = "0016_trade_insights"
down_revision = "0015_buyer_sourcing"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The initial migration creates tables from current model metadata on a fresh database.
    op.create_table(
        "trade_imports",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        if_not_exists=True,
    )
    op.create_table(
        "trade_source_rows",
        sa.Column("import_digest", sa.String(64), sa.ForeignKey("trade_imports.digest"), primary_key=True),
        sa.Column("row_number", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("record_key", sa.String(80), nullable=False),
        sa.Column("fields", sa.JSON(), nullable=False),
        if_not_exists=True,
    )
    op.create_index("ix_trade_source_rows_record_key", "trade_source_rows", ["record_key"], if_not_exists=True)


def downgrade() -> None:
    op.drop_table("trade_source_rows")
    op.drop_table("trade_imports")
