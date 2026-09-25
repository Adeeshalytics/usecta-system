"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import type {
  AnalyticsOverview,
  CompetitorMatrix,
  OutcomeSummary,
} from "@/lib/types";
import EmptyState from "@/components/shared/EmptyState";
import { useChartColors } from "@/lib/theme";

const OUTCOME_COLORS: Record<string, string> = {
  Won: "#22C55E",
  Lost: "#EF4444",
  "No Award": "#6B7280",
  Partial: "#F59E0B",
  Pending: "#3B82F6",
};

export default function AnalyticsPage() {
  const chart = useChartColors();
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [matrix, setMatrix] = useState<CompetitorMatrix | null>(null);
  const [wl, setWl] = useState<OutcomeSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.analyticsOverview(),
      api.competitorMatrix(),
      api.winLoss(),
    ])
      .then(([o, m, w]) => {
        setOverview(o);
        setMatrix(m);
        setWl(w);
      })
      .finally(() => setLoading(false));
  }, []);

  const cellLookup = useMemo(() => {
    const m = new Map<string, { bids: number; lowest: number }>();
    matrix?.data.forEach((d) =>
      m.set(`${d.agent_id}|${d.category}`, { bids: d.bids, lowest: d.lowest })
    );
    return m;
  }, [matrix]);

  const maxBids = useMemo(
    () => Math.max(1, ...(matrix?.data.map((d) => d.bids) ?? [1])),
    [matrix]
  );

  const wlData = wl
    ? [
        { name: "Won", value: wl.won },
        { name: "Lost", value: wl.lost },
        { name: "No Award", value: wl.no_award },
        { name: "Partial", value: wl.partial },
        { name: "Pending", value: wl.pending },
      ].filter((d) => d.value > 0)
    : [];

  if (loading) return <div className="text-sm text-muted">Loading…</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-primary">Analytics</h1>
        <p className="text-sm text-muted">
          Price benchmarks, local agent activity, and bid outcomes.
        </p>
      </div>

      {overview && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {(
            [
              ["Items tracked", overview.items_tracked],
              ["Historical records", overview.historical_records],
              ["Active tenders", overview.active_tenders],
              ["Local agents", overview.local_agents],
              ["Workspace items", overview.workspace_items],
            ] as const
          ).map(([label, val]) => (
            <div key={label} className="card p-5">
              <div className="text-2xl font-semibold text-primary mono">{val}</div>
              <div className="text-xs text-muted mt-1">{label}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h2 className="text-sm font-medium text-primary mb-4">
            Bid outcomes (win / loss)
          </h2>
          {wlData.length === 0 ? (
            <p className="text-sm text-muted">
              No recorded outcomes yet. Log outcomes on a tender&apos;s submission
              page.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={wlData}>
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
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {wlData.map((d) => (
                    <Cell key={d.name} fill={OUTCOME_COLORS[d.name]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-medium text-primary mb-1">
            Local agent matrix
          </h2>
          <p className="text-[11px] text-muted mb-3">
            Bids per agent × category. Green count = times they held the lowest
            price.
          </p>
          {!matrix || matrix.agents.length === 0 ? (
            <p className="text-sm text-muted">
              No local agent data yet. Upload historical tender sheets.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-muted">
                    <th className="text-left px-2 py-1 font-medium">Agent</th>
                    {matrix.categories.map((cat) => (
                      <th key={cat} className="px-2 py-1 font-medium text-center">
                        {cat}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.agents.map((a) => (
                    <tr key={a.id} className="border-t border-border">
                      <td className="px-2 py-1.5 text-primary whitespace-nowrap">
                        {a.name}
                      </td>
                      {matrix.categories.map((cat) => {
                        const cell = cellLookup.get(`${a.id}|${cat}`);
                        const intensity = cell
                          ? 0.1 + (cell.bids / maxBids) * 0.5
                          : 0;
                        return (
                          <td
                            key={cat}
                            className="px-2 py-1.5 text-center"
                            style={{
                              background: cell
                                ? `rgba(59,130,246,${intensity})`
                                : undefined,
                            }}
                          >
                            {cell ? (
                              <span className="mono text-primary">
                                {cell.bids}
                                {cell.lowest > 0 && (
                                  <span className="text-success ml-1">
                                    ↓{cell.lowest}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
