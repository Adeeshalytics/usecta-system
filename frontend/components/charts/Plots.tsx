"use client";

/** Every chart drawn with Recharts. Use them through ./Charts, which loads this
 *  file separately from the page. Charts appear complete: no drawing animation. */
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PriceHistoryRow, PriceTrendPoint, PriceTrendPrice } from "@/lib/types";
import { useCurrency, type Ccy } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";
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
export function PriceTrendPlot({ rows }: { rows: PriceHistoryRow[] }) {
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
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Lowest price of one item, tender by tender; hover a point for every price. */
export function FluctuationPlot({ points }: { points: PriceTrendPoint[] }) {
  const { ccy } = useCurrency();
  const c = useChartColors();
  const chartData = useMemo(
    () =>
      points.map((p) => ({
        tender: p.tender.replace("SPMC/", ""),
        reference: p.tender,
        lowest: ccy === "USD" ? p.lowest_usd : p.lowest_lkr,
        prices: p.prices,
      })),
    [points, ccy]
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

  return (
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
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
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
              p.manufacturer?.trim() ||
              p.trader?.trim() ||
              p.local_agent?.trim() ||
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

const OUTCOME_COLORS: Record<string, string> = {
  Won: "#22C55E",
  Lost: "#EF4444",
  "No Award": "#6B7280",
  Partial: "#F59E0B",
  Pending: "#3B82F6",
};

/** Won / lost / pending counts. */
export function OutcomePlot({ data }: { data: { name: string; value: number }[] }) {
  const chart = useChartColors();
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data}>
        <XAxis
          dataKey="name"
          tick={{ fill: chart.axis, fontSize: 12 }}
          axisLine={{ stroke: chart.grid }}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: chart.axis, fontSize: 12 }}
          axisLine={{ stroke: chart.grid }}
          tickLine={false}
        />
        <Tooltip
          contentStyle={{
            background: chart.tooltipBg,
            border: `1px solid ${chart.grid}`,
            borderRadius: 8,
            color: chart.tooltipText,
          }}
          cursor={{ fill: chart.grid, fillOpacity: 0.4 }}
        />
        <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.name} fill={OUTCOME_COLORS[d.name]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Shipment records per month. */
export function MonthPlot({ data }: { data: { month: string; count: number }[] }) {
  const chart = useChartColors();
  return (
    <ResponsiveContainer width="100%" height={210}>
      <BarChart data={data} accessibilityLayer>
        <XAxis dataKey="month" tick={{ fill: chart.axis, fontSize: 11 }} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fill: chart.axis, fontSize: 11 }} width={35} tickLine={false} />
        <Tooltip contentStyle={{ background: chart.tooltipBg, borderColor: chart.grid, color: chart.tooltipText }} />
        <Bar name="Records" dataKey="count" fill={chart.line} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
