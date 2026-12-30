"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { PriceTrendPoint, PriceTrends } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
import { useCached } from "@/lib/useCached";
import { FluctuationPlot, useChartsSoon } from "./Charts";

const NONE: PriceTrendPoint[] = [];

/** The list is A–Z; start on the item with the longest history (then the biggest
 *  mover), so the first chart spans the full timeline. */
function longest(items: PriceTrends["items"]) {
  return [...items].sort(
    (a, b) => b.points.length - a.points.length || Math.abs(b.change_pct ?? 0) - Math.abs(a.change_pct ?? 0)
  )[0]?.item_id;
}

export default function PriceFluctuationChart() {
  const { ccy } = useCurrency();
  const { data, loading } = useCached("price-trends", api.priceTrends);
  const [picked, setPicked] = useState<string | null>(null);
  useChartsSoon();

  const first = useMemo(() => longest(data?.items ?? []), [data]);
  const item = data?.items.find((i) => i.item_id === picked) ?? data?.items.find((i) => i.item_id === first) ?? null;
  const selected = item?.item_id ?? "";

  if (loading)
    return (
      <div className="card p-6 min-h-[366px] text-sm text-muted">Loading price trends…</div>
    );

  if (!data || data.items.length === 0)
    return (
      <div className="card p-6">
        <h2 className="text-sm font-medium text-primary mb-1">
          Lowest-price fluctuation
        </h2>
        <p className="text-sm text-muted">
          No priced items yet. Upload past-tender sheets to see prices here.
        </p>
      </div>
    );

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-medium text-primary">
            Lowest-price fluctuation
          </h2>
          <p className="text-[11px] text-muted">
            Lowest {ccy}/kg per tender · {data.items.length} items · hover a point
            for every price
          </p>
        </div>
        <div className="flex items-center gap-3">
          {item?.change_pct != null && (
            <span
              className={`text-sm mono font-medium ${
                item.change_pct > 0
                  ? "text-danger"
                  : item.change_pct < 0
                  ? "text-success"
                  : "text-muted"
              }`}
            >
              {item.change_pct > 0 ? "▲" : item.change_pct < 0 ? "▼" : ""}{" "}
              {item.change_pct > 0 ? "+" : ""}
              {item.change_pct}%
            </span>
          )}
          <select
            className="input max-w-[260px]"
            value={selected}
            onChange={(e) => setPicked(e.target.value)}
          >
            {data.items.map((i) => (
              <option key={i.item_id} value={i.item_id}>
                {i.item_name}
                {i.change_pct != null
                  ? `  (${i.change_pct > 0 ? "+" : ""}${i.change_pct}%)`
                  : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <FluctuationPlot points={item?.points ?? NONE} />
    </div>
  );
}
