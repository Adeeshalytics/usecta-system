"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Competitor } from "@/lib/types";
import EmptyState from "@/components/shared/EmptyState";

export default function CompetitorsPage() {
  const [rows, setRows] = useState<Competitor[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api
        .listCompetitors(q || undefined)
        .then(setRows)
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-primary">Competitors</h1>
        <p className="text-sm text-muted">
          Local agents seen across historical tenders. Built automatically from
          uploaded price data.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          className="input pl-9"
          placeholder="Search agent…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No competitors yet"
          description="Local agents appear here once you upload historical tender price sheets."
        />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2.5 font-medium">Agent</th>
                <th className="px-5 py-2.5 font-medium">Country</th>
                <th className="px-5 py-2.5 font-medium">Bids seen</th>
                <th className="px-5 py-2.5 font-medium">Times lowest</th>
                <th className="px-5 py-2.5 font-medium">Win rate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const winRate =
                  c.bid_count > 0
                    ? Math.round((c.lowest_count / c.bid_count) * 100)
                    : 0;
                return (
                  <tr key={c.id} className="border-t border-border hover:bg-border/20">
                    <td className="px-5 py-3">
                      <Link
                        href={`/competitors/${c.id}`}
                        className="text-accent hover:underline"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-muted">{c.country ?? "—"}</td>
                    <td className="px-5 py-3 mono text-primary">{c.bid_count}</td>
                    <td className="px-5 py-3 mono text-success">
                      {c.lowest_count}
                    </td>
                    <td className="px-5 py-3 mono text-muted">{winRate}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
