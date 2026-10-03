"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import type { PriceTrendPrice, PriceTrends } from "@/lib/types";
import { useCurrency, type Ccy } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";
import { fitAxis } from "@/lib/chart";
import { useChartColors } from "@/lib/theme";

export default function PriceFluctuationChart() {
  const { ccy } = useCurrency();
  const c = useChartColors();
  const [data, setData] = useState<PriceTrends | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .priceTrends()
      .then((d) => {
        setData(d);
        // The list is A–Z; start on the item with the longest history (then the
        // biggest mover), so the first chart spans the full timeline.
        const first = [...d.items].sort(
          (a, b) => b.points.length - a.points.length || Math.abs(b.change_pct ?? 0) - Math.abs(a.change_pct ?? 0)
        )[0];
        if (first) setSelected(first.item_id);
      })
      .finally(() => setLoading(false));
  }, []);

  const item = useMemo(
    () => data?.items.find((i) => i.item_id === selected) ?? null,
    [data, selected]
  );

  const chartData = useMemo(
    () =>
      item?.points.map((p) => ({
        tender: p.tender.replace("SPMC/", ""),
        reference: p.tender,
        lowest: ccy === "USD" ? p.lowest_usd : p.lowest_lkr,
        prices: p.prices,
      })) ?? [],
    [item, ccy]
  );

  const axis = useMemo(() => fitAxis(chartData.map((d) => d.lowest)), [chartData]);
  const axisFmt = (v: number) => {
    const digits = Math.max(axis.decimals, ccy === "USD" ? 2 : 0);
    const n = Number(v).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return ccy === "USD" ? `$${n}` : `Rs ${n}`;
  };

  const fmt = (v: number) =>
    ccy === "USD"
      ? `$${Number(v).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
      : `Rs ${Number(v).toLocaleString()}`;

  if (loading)
    return (
      <div className="card p-6 text-sm text-muted">Loading price trends…</div>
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
            onChange={(e) => setSelected(e.target.value)}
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

      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={chartData} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
          <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
          <XAxis
            dataKey="tender"
            tick={{ fill: c.axis, fontSize: 12 }}
            axisLine={{ stroke: c.grid }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: c.axis, fontSize: 12 }}
            axisLine={{ stroke: c.grid }}
            tickLine={false}
            width={80}
            domain={axis.domain}
            ticks={axis.ticks}
            tickFormatter={axisFmt}
          />
          <Tooltip
            content={({ active, payload }) =>
              active && payload?.length ? (
                <PricesCard
                  reference={payload[0].payload.reference}
                  prices={payload[0].payload.prices}
                  ccy={ccy}
                  fmt={fmt}
                  style={{ background: c.tooltipBg, borderColor: c.grid, color: c.tooltipText }}
                />
              ) : null
            }
          />
          <Line
            type="monotone"
            dataKey="lowest"
            stroke={c.line}
            strokeWidth={2}
            dot={{ fill: c.line, r: 4 }}
            activeDot={{ r: 6 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Hover card: every price recorded in the tender, lowest first. */
function PricesCard({
  reference,
  prices,
  ccy,
  fmt,
  style,
}: {
  reference: string;
  prices: PriceTrendPrice[];
  ccy: Ccy;
  fmt: (v: number) => string;
  style: React.CSSProperties;
}) {
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-lg max-w-[320px]" style={style}>
      <div className="font-medium mb-1.5">
        {reference} · {prices.length} price{prices.length === 1 ? "" : "s"}
      </div>
      <table className="w-full">
        <tbody>
          {prices.map((p, i) => {
            const shown = ccy === "USD" ? p.price_usd : p.price_lkr;
            // Quoted in another currency: show the original too.
            const quoted = p.price != null && p.currency && p.currency !== ccy ? formatMoney(p.price, p.currency) : null;
            const displayName =
              p.display_name?.trim() ||
              p.local_agent?.trim() ||
              p.manufacturer?.trim() ||
              p.trader?.trim() ||
              "Unknown";
            return (
              <tr key={i} className={i === 0 ? "text-success" : undefined}>
                <td className="pr-3 py-0.5 truncate max-w-[170px]" title={displayName}>
                  {displayName}
                </td>
                <td className="py-0.5 text-right mono whitespace-nowrap">
                  {shown != null ? fmt(shown) : "—"}
                  {quoted && <div className="text-[10px] opacity-60">quoted {quoted}</div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {prices.length > 1 && <div className="mt-1 text-[10px] opacity-60">Lowest in green</div>}
    </div>
  );
}
