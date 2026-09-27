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

  // Oldest tender on the left, latest on the right — the same order as the
  // dashboard chart: by reference (SPMC/02/2025 -> year 2025, number 2), then
  // closing date for references without that pattern (e.g. private tenders).
  const tenderKey = (r: PriceHistoryRow) => r.tender_reference ?? "—";
  const closing = new Map(priced.map((r) => [tenderKey(r), r.closing_date ?? ""]));
  const seq = (ref: string): [number, number] => {
    const m = ref.match(/\/(\d+)\/(\d+)/);
    if (m) return [Number(m[2]), Number(m[1])];
    const year = Number((closing.get(ref) ?? "").slice(0, 4));
    return [year || 9999, 9999];
  };
  const tenders = Array.from(new Set(priced.map(tenderKey))).sort((a, b) => {
    const [ya, na] = seq(a);
    const [yb, nb] = seq(b);
    return ya - yb || na - nb || (closing.get(a) ?? "").localeCompare(closing.get(b) ?? "") || a.localeCompare(b);
  });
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
