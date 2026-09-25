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
import type { PriceTrends } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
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
      .priceTrends(2)
      .then((d) => {
        setData(d);
        if (d.items.length) setSelected(d.items[0].item_id);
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
        lowest: ccy === "USD" ? p.lowest_usd : p.lowest_lkr,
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
          Needs an item priced in at least two tenders. Upload more historical
          data to see trends.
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
            Lowest {ccy}/kg per tender · {data.items.length} items tracked across
            tenders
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
            contentStyle={{
              background: c.tooltipBg,
              border: `1px solid ${c.grid}`,
              borderRadius: 8,
              color: c.tooltipText,
            }}
            formatter={(v: number) => [fmt(v), "Lowest"]}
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
