"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { Competitor, CompetitorHistoryRow } from "@/lib/types";
import { useCurrency } from "@/lib/currency";

export default function CompetitorDetailPage() {
  const { id } = useParams() as { id: string };
  const { money } = useCurrency();
  const [c, setC] = useState<Competitor | null>(null);
  const [rows, setRows] = useState<CompetitorHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getCompetitor(id), api.competitorHistory(id)])
      .then(([comp, hist]) => {
        setC(comp);
        setRows(hist);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="text-sm text-muted">Loading…</div>;
  if (!c) return <div className="text-sm text-danger">Not found.</div>;

  return (
    <div className="space-y-6 max-w-5xl">
      <Link
        href="/competitors"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to competitors
      </Link>

      <div>
        <h1 className="text-xl font-semibold text-primary">{c.name}</h1>
        <p className="text-sm text-muted mt-1">{c.country ?? "—"}</p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="text-2xl font-semibold text-primary mono">
            {c.bid_count}
          </div>
          <div className="text-xs text-muted mt-1">Bids seen</div>
        </div>
        <div className="card p-5">
          <div className="text-2xl font-semibold text-success mono">
            {c.lowest_count}
          </div>
          <div className="text-xs text-muted mt-1">Times lowest in tender</div>
        </div>
        <div className="card p-5">
          <div className="text-2xl font-semibold text-primary mono">
            {c.bid_count > 0
              ? Math.round((c.lowest_count / c.bid_count) * 100)
              : 0}
            %
          </div>
          <div className="text-xs text-muted mt-1">Lowest-price rate</div>
        </div>
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Bid history ({rows.length})
          </h2>
        </div>
        {rows.length === 0 ? (
          <div className="p-5 text-sm text-muted">No bid records.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2 font-medium">Item</th>
                <th className="px-5 py-2 font-medium">Tender</th>
                <th className="px-5 py-2 font-medium">Their price (LKR)</th>
                <th className="px-5 py-2 font-medium">Item lowest</th>
                <th className="px-5 py-2 font-medium">Δ vs lowest</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="px-5 py-3">
                    {r.item_id ? (
                      <Link
                        href={`/items/${r.item_id}`}
                        className="text-accent hover:underline"
                      >
                        {r.item_name}
                      </Link>
                    ) : (
                      <span className="text-primary">{r.item_name}</span>
                    )}
                  </td>
                  <td className="px-5 py-3 mono text-muted">
                    {r.tender_reference ?? "—"}
                  </td>
                  <td className="px-5 py-3 mono text-primary">
                    {money(r.unit_price_lkr)}
                    {r.is_lowest_in_tender && (
                      <span className="ml-2 text-[10px] text-success">
                        lowest
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 mono text-muted">
                    {money(r.item_lowest_lkr)}
                  </td>
                  <td className="px-5 py-3 mono">
                    {r.diff_pct == null ? (
                      "—"
                    ) : (
                      <span
                        className={
                          r.diff_pct <= 0
                            ? "text-success"
                            : r.diff_pct <= 10
                            ? "text-warning"
                            : "text-danger"
                        }
                      >
                        {r.diff_pct > 0 ? "+" : ""}
                        {r.diff_pct}%
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
