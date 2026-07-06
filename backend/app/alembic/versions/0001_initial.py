"""initial schema + item_price_stats materialized view

Revision ID: 0001_initial
Revises:
Create Date: 2026-07-01

"""
from typing import Sequence, Union

from alembic import op

from app.database import Base
import app.models  # noqa: F401  (populates Base.metadata)

revision: str = "0001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


MATERIALIZED_VIEW = """
CREATE MATERIALIZED VIEW item_price_stats AS
SELECT
  item_id,
  MIN(unit_price_lkr)  AS lowest,
  AVG(unit_price_lkr)  AS average,
  MAX(unit_price_lkr)  AS highest,
  COUNT(*)             AS records,
  (
    SELECT row_to_json(sub) FROM (
      SELECT
        hp.id,
        hp.tender_id,
        t.reference        AS tender_reference,
        hp.unit_price      AS price_original,
        hp.currency,
        hp.unit_price_lkr  AS price_lkr,
        hp.quantity,
        hp.unit,
        la.name            AS local_agent_name,
        tr.company_name    AS trader_name,
        mf.name            AS manufacturer_name,
        hp.notes,
        bsi.outcome
      FROM historical_prices hp
      LEFT JOIN tenders       t   ON t.id  = hp.tender_id
      LEFT JOIN local_agents  la  ON la.id = hp.local_agent_id
      LEFT JOIN traders       tr  ON tr.id = hp.trader_id
      LEFT JOIN manufacturers mf  ON mf.id = hp.manufacturer_id
      LEFT JOIN bid_submission_items bsi ON bsi.tender_item_id = hp.id
      WHERE hp.item_id = h.item_id
      ORDER BY hp.unit_price_lkr ASC
      LIMIT 1
    ) sub
  ) AS lowest_price_detail
FROM historical_prices h
WHERE item_id IS NOT NULL
GROUP BY item_id;
"""


def upgrade() -> None:
    bind = op.get_bind()
    # pgcrypto is not required (UUIDs generated client-side), but harmless if present.
    Base.metadata.create_all(bind=bind)
    op.execute(MATERIALIZED_VIEW)
    op.execute(
        "CREATE UNIQUE INDEX item_price_stats_item_id_idx "
        "ON item_price_stats (item_id);"
    )


def downgrade() -> None:
    op.execute("DROP MATERIALIZED VIEW IF EXISTS item_price_stats;")
    Base.metadata.drop_all(bind=op.get_bind())
