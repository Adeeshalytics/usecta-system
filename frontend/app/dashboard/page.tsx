"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { DeadlineEvent, Tender } from "@/lib/types";
import { daysUntil, formatDate } from "@/lib/utils";
import CountdownBadge from "@/components/shared/CountdownBadge";
import StatusBadge from "@/components/shared/StatusBadge";
import PriceFluctuationChart from "@/components/charts/PriceFluctuationChart";

const EVENT_LABEL: Record<string, { text: string; color: string }> = {
  closing: { text: "Closing", color: "text-danger" },
  pre_bid: { text: "Pre-bid", color: "text-accent" },
  bid_bond_expiry: { text: "Bond expiry", color: "text-warning" },
};

export default function DashboardPage() {
  const [tenders, setTenders] = useState<Tender[]>([]);
  const [events, setEvents] = useState<DeadlineEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .listTenders()
      .then(setTenders)
      .finally(() => setLoading(false));
    api.deadlines().then(setEvents).catch(() => setEvents([]));
  }, []);

  const active = tenders.filter((t) => t.status === "active");
  const closingSoon = active.filter((t) => {
    const d = daysUntil(t.closing_date);
    return d !== null && d >= 0 && d <= 7;
  });

  const stats = [
    { label: "Active Tenders", value: active.length },
    { label: "Closing This Week", value: closingSoon.length },
    { label: "Items Missing Quotes", value: "—" },
    { label: "Documents Pending", value: "—" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-primary">Dashboard</h1>
        <p className="text-sm text-muted">
          Overview of active tenders and upcoming deadlines.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="text-2xl font-semibold text-primary mono">
              {loading ? "…" : s.value}
            </div>
            <div className="text-xs text-muted mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      <PriceFluctuationChart />

      <div className="card">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">Upcoming deadlines</h2>
          <Link href="/tenders" className="text-xs text-accent hover:underline">
            View all tenders
          </Link>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-muted">Loading…</div>
        ) : active.length === 0 ? (
          <div className="p-6 text-sm text-muted">
            No active tenders yet.{" "}
            <Link href="/tenders/new" className="text-accent hover:underline">
              Create one
            </Link>
            .
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted text-xs uppercase tracking-wide">
                  <th className="px-5 py-2 font-medium">Reference</th>
                  <th className="px-5 py-2 font-medium">Title</th>
                  <th className="px-5 py-2 font-medium">Closing</th>
                  <th className="px-5 py-2 font-medium">Countdown</th>
                  <th className="px-5 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {active
                  .slice()
                  .sort(
                    (a, b) =>
                      (daysUntil(a.closing_date) ?? 9999) -
                      (daysUntil(b.closing_date) ?? 9999)
                  )
                  .map((t) => (
                    <tr
                      key={t.id}
                      className="border-t border-border hover:bg-border/20"
                    >
                      <td className="px-5 py-3">
                        <Link
                          href={`/tenders/${t.id}`}
                          className="text-accent hover:underline mono"
                        >
                          {t.reference}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-primary">{t.title ?? "—"}</td>
                      <td className="px-5 py-3 text-muted">
                        {formatDate(t.closing_date)}
                      </td>
                      <td className="px-5 py-3">
                        <CountdownBadge date={t.closing_date} />
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={t.status} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Alerts & upcoming deadlines
          </h2>
        </div>
        {events.length === 0 ? (
          <div className="p-6 text-sm text-muted">
            No upcoming deadlines. Set closing dates and bid bond expiries on
            your tenders.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {events.slice(0, 12).map((e, i) => {
              const cfg = EVENT_LABEL[e.type];
              const days = daysUntil(e.date);
              return (
                <li
                  key={i}
                  className="flex items-center justify-between px-5 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className={`text-[11px] font-medium ${cfg.color}`}>
                      {cfg.text}
                    </span>
                    {e.tender_id ? (
                      <Link
                        href={`/tenders/${e.tender_id}`}
                        className="text-sm text-primary hover:underline"
                      >
                        {e.label}
                      </Link>
                    ) : (
                      <span className="text-sm text-primary">{e.label}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted">
                      {formatDate(e.date)}
                    </span>
                    {days != null && (
                      <span
                        className={`text-[11px] mono ${
                          days < 0
                            ? "text-muted"
                            : days <= 3
                            ? "text-danger"
                            : days <= 7
                            ? "text-warning"
                            : "text-muted"
                        }`}
                      >
                        {days < 0 ? "past" : `${days}d`}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
