"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PriceHistoryRow } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
import { fitAxis } from "@/lib/chart";
import { useChartColors } from "@/lib/theme";

const COLORS = [
  "#3B82F6",
  "#22C55E",
  "#F59E0B",
  "#EF4444",
  "#A855F7",
  "#14B8A6",
  "#EC4899",
];

/** Pivots price history into one line series per local agent, x = tender. */
export default function PriceTrendChart({ rows }: { rows: PriceHistoryRow[] }) {
  const { ccy } = useCurrency();
  const c = useChartColors();
  // USD: the price as quoted, never LKR / today's rate.
  const value = (r: PriceHistoryRow) => (ccy === "USD" ? r.unit_price_usd : r.unit_price_lkr);
  const priced = rows.filter((r) => r.unit_price_lkr != null);
  if (priced.length === 0) {
    return (
      <div className="text-sm text-muted py-8 text-center">
        No priced records to chart yet.
      </div>
    );
  }

  // Order tenders by closing date (fallback: reference).
  const tenderKey = (r: PriceHistoryRow) => r.tender_reference ?? "—";
  const tenders = Array.from(new Set(priced.map(tenderKey)));
  const agents = Array.from(
    new Set(priced.map((r) => r.local_agent ?? "Unknown"))
  );

  const data = tenders.map((t) => {
    const point: Record<string, unknown> = { tender: t };
    for (const a of agents) {
      const match = priced.find(
        (r) => tenderKey(r) === t && (r.local_agent ?? "Unknown") === a
      );
      if (match && value(match) != null) point[a] = value(match);
    }
    return point;
  });

  const axis = fitAxis(data.flatMap((p) => agents.map((a) => p[a] as number | undefined)));
  const axisFmt = (v: number) => {
    const n = Number(v).toLocaleString(undefined, {
      minimumFractionDigits: axis.decimals,
      maximumFractionDigits: axis.decimals,
    });
    return ccy === "USD" ? `$${n}` : `Rs ${n}`;
  };

  return (
    <ResponsiveContainer width="100%" height={320}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
        <XAxis dataKey="tender" stroke={c.axis} fontSize={12} />
        <YAxis
          stroke={c.axis}
          fontSize={12}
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
            fontSize: 12,
          }}
          labelStyle={{ color: c.tooltipText }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {agents.map((a, i) => (
          <Line
            key={a}
            type="monotone"
            dataKey={a}
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2}
            dot={{ r: 3 }}
            connectNulls
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
