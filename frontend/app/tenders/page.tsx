"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useCached } from "@/lib/useCached";
import { formatDate } from "@/lib/utils";
import CountdownBadge from "@/components/shared/CountdownBadge";
import StatusBadge from "@/components/shared/StatusBadge";
import { TenderTypeTag } from "@/components/tenders/TenderType";
import EmptyState from "@/components/shared/EmptyState";

const FILTERS = ["all", "active", "closed", "awarded", "cancelled"];

export default function TendersPage() {
  const [filter, setFilter] = useState("all");
  const status = filter === "all" ? undefined : filter;
  const { data: tenders = [], loading } = useCached(status ? `tenders?${status}` : "tenders", () => api.listTenders(status));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[10rem]">
          <h1 className="text-lg font-semibold text-primary">Tenders</h1>
          <p className="text-sm text-muted">All tenders and their status.</p>
        </div>
        <Link href="/tenders/new" className="btn-primary">
          <Plus size={16} /> New Tender
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-md text-xs capitalize transition-colors ${
              filter === f
                ? "bg-accent text-white"
                : "border border-border text-muted hover:text-primary"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : tenders.length === 0 ? (
        <EmptyState
          title="No tenders yet"
          description="Create your first tender to start tracking deadlines, bid bonds, and item pricing."
          ctaLabel="Create Tender"
          ctaHref="/tenders/new"
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2.5 font-medium">Reference</th>
                <th className="px-5 py-2.5 font-medium">Title</th>
                <th className="px-5 py-2.5 font-medium">Authority</th>
                <th className="px-5 py-2.5 font-medium">Closing</th>
                <th className="px-5 py-2.5 font-medium">Countdown</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {tenders.map((t) => (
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
                    <TenderTypeTag type={t.tender_type} className="ml-2" />
                  </td>
                  <td className="px-5 py-3 text-primary">{t.title ?? "—"}</td>
                  <td className="px-5 py-3 text-muted">{t.authority}</td>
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
  );
}
