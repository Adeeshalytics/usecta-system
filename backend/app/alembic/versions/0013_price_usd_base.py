"""USD is the base currency: historical_prices.unit_price_usd + benchmarks ranked in USD

Every tender, bid and quote is in USD; LKR is only a reference conversion for
staff. Adds unit_price_usd (the quoted price for USD bids; for the few bids in
another currency, LKR / the USD rate their tender was recorded at) and rebuilds
item_price_stats to rank by it. unit_price and unit_price_lkr are not touched.

Revision ID: 0013_price_usd_base
Revises: 0012_tender_type
Create Date: 2026-09-25

"""
from typing import Sequence, Union

from alembic import op

revision: str = "0013_price_usd_base"
down_revision: Union[str, None] = "0012_tender_type"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# lowest / average / highest: LKR (reference); *_usd: USD, the base. The
# lowest bid is the lowest in USD.
MATERIALIZED_VIEW = """
CREATE MATERIALIZED VIEW item_price_stats AS
SELECT
  item_id,
  (SELECT x.unit_price_lkr FROM historical_prices x
    WHERE x.item_id = h.item_id AND x.unit_price_usd IS NOT NULL
    ORDER BY x.unit_price_usd ASC LIMIT 1)   AS lowest,
  AVG(unit_price_lkr)                         AS average,
  (SELECT x.unit_price_lkr FROM historical_prices x
    WHERE x.item_id = h.item_id AND x.unit_price_usd IS NOT NULL
    ORDER BY x.unit_price_usd DESC LIMIT 1)  AS highest,
  MIN(unit_price_usd)                         AS lowest_usd,
  AVG(unit_price_usd)                         AS average_usd,
  MAX(unit_price_usd)                         AS highest_usd,
  COUNT(*)                                    AS records,
  (
    SELECT row_to_json(sub) FROM (
      SELECT
        hp.id,
        hp.tender_id,
        t.reference        AS tender_reference,
        hp.unit_price      AS price_original,
        hp.currency,
        hp.unit_price_usd  AS price_usd,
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
      WHERE hp.item_id = h.item_id AND hp.unit_price_usd IS NOT NULL
      ORDER BY hp.unit_price_usd ASC
      LIMIT 1
    ) sub
  ) AS lowest_price_detail
FROM historical_prices h
WHERE item_id IS NOT NULL
GROUP BY item_id;
"""


def upgrade() -> None:
    op.execute("ALTER TABLE historical_prices ADD COLUMN IF NOT EXISTS unit_price_usd NUMERIC(15, 4)")
    # USD bids: the price as quoted.
    op.execute("UPDATE historical_prices SET unit_price_usd = unit_price "
               "WHERE unit_price_usd IS NULL AND upper(currency) = 'USD' AND unit_price IS NOT NULL")
    # Other currencies: LKR / the USD rate their tender's USD bids were recorded at...
    op.execute(
        """
        UPDATE historical_prices hp SET unit_price_usd = ROUND(hp.unit_price_lkr / r.rate, 4)
        FROM (SELECT tender_id, MAX(exchange_rate_used) AS rate FROM historical_prices
              WHERE upper(currency) = 'USD' AND exchange_rate_used > 0 GROUP BY tender_id) r
        WHERE r.tender_id = hp.tender_id AND hp.unit_price_usd IS NULL AND hp.unit_price_lkr IS NOT NULL
        """
    )
    # ...or, for a tender without USD bids, the USD rate on file at its closing date (else the oldest).
    op.execute(
        """
        UPDATE historical_prices hp SET unit_price_usd = ROUND(hp.unit_price_lkr / COALESCE(
            (SELECT er.rate FROM exchange_rates er, tenders t
              WHERE t.id = hp.tender_id AND er.from_currency = 'USD' AND er.to_currency = 'LKR'
                AND er.rate_date <= t.closing_date::date ORDER BY er.rate_date DESC LIMIT 1),
            (SELECT er.rate FROM exchange_rates er
              WHERE er.from_currency = 'USD' AND er.to_currency = 'LKR' ORDER BY er.rate_date ASC LIMIT 1)), 4)
        WHERE hp.unit_price_usd IS NULL AND hp.unit_price_lkr IS NOT NULL
        """
    )
    op.execute("DROP MATERIALIZED VIEW IF EXISTS item_price_stats")
    op.execute(MATERIALIZED_VIEW)
    op.execute("CREATE UNIQUE INDEX item_price_stats_item_id_idx ON item_price_stats (item_id)")


def downgrade() -> None:
    op.execute("DROP MATERIALIZED VIEW IF EXISTS item_price_stats")
    op.execute(
        """
        CREATE MATERIALIZED VIEW item_price_stats AS
        SELECT item_id, MIN(unit_price_lkr) AS lowest, AVG(unit_price_lkr) AS average,
               MAX(unit_price_lkr) AS highest, COUNT(*) AS records, NULL::json AS lowest_price_detail
        FROM historical_prices WHERE item_id IS NOT NULL GROUP BY item_id
        """
    )
    op.execute("CREATE UNIQUE INDEX item_price_stats_item_id_idx ON item_price_stats (item_id)")
    op.execute("ALTER TABLE historical_prices DROP COLUMN IF EXISTS unit_price_usd")
