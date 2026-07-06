"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Trader } from "@/lib/types";
import EmptyState from "@/components/shared/EmptyState";

export default function TradersPage() {
  const [traders, setTraders] = useState<Trader[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api
        .listTraders(q || undefined)
        .then(setTraders)
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-primary">
            Traders / Suppliers
          </h1>
          <p className="text-sm text-muted">
            Suppliers you source quotes from. Full CRM + scores come in Phase 3.
          </p>
        </div>
        <Link href="/traders/new" className="btn-primary">
          <Plus size={16} /> Add Trader
        </Link>
      </div>

      <div className="relative max-w-md">
        <Search
          size={16}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
        />
        <input
          className="input pl-9"
          placeholder="Search company…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : traders.length === 0 ? (
        <EmptyState
          title="No traders yet"
          description="Add suppliers so you can attach their quotes to tender items."
          ctaLabel="Add Trader"
          ctaHref="/traders/new"
        />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2.5 font-medium">Company</th>
                <th className="px-5 py-2.5 font-medium">Contact</th>
                <th className="px-5 py-2.5 font-medium">Country</th>
                <th className="px-5 py-2.5 font-medium">Email</th>
                <th className="px-5 py-2.5 font-medium">Phone</th>
              </tr>
            </thead>
            <tbody>
              {traders.map((t) => (
                <tr key={t.id} className="border-t border-border hover:bg-border/20">
                  <td className="px-5 py-3">
                    <Link
                      href={`/traders/${t.id}`}
                      className="text-accent hover:underline"
                    >
                      {t.company_name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {t.contact_person ?? "—"}
                  </td>
                  <td className="px-5 py-3 text-muted">{t.country ?? "—"}</td>
                  <td className="px-5 py-3 text-muted">{t.email ?? "—"}</td>
                  <td className="px-5 py-3 text-muted mono">{t.phone ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
