"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Manufacturer } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import EmptyState from "@/components/shared/EmptyState";

function GmpBadge({ status }: { status: string | null }) {
  const map: Record<string, string> = {
    valid: "bg-success/15 text-success",
    expired: "bg-danger/15 text-danger",
    unknown: "bg-muted/15 text-muted",
  };
  const s = status ?? "unknown";
  return (
    <span className={`px-2 py-0.5 rounded text-[11px] ${map[s] ?? map.unknown}`}>
      {s}
    </span>
  );
}

export default function ManufacturersPage() {
  const [rows, setRows] = useState<Manufacturer[]>([]);
  const [q, setQ] = useState("");
  const [gmp, setGmp] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api
        .listManufacturers({ q: q || undefined, gmp_status: gmp || undefined })
        .then(setRows)
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, gmp]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-primary">Manufacturers</h1>
          <p className="text-sm text-muted">
            Manufacturer registry with GMP / NDQAL compliance.
          </p>
        </div>
        <Link href="/manufacturers/new" className="btn-primary">
          <Plus size={16} /> Add Manufacturer
        </Link>
      </div>

      <div className="flex gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            className="input pl-9"
            placeholder="Search manufacturer…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          className="input max-w-[160px]"
          value={gmp}
          onChange={(e) => setGmp(e.target.value)}
        >
          <option value="">All GMP status</option>
          <option value="valid">GMP valid</option>
          <option value="expired">GMP expired</option>
          <option value="unknown">GMP unknown</option>
        </select>
      </div>

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No manufacturers yet"
          description="Add manufacturers to track compliance and link them to your traders."
          ctaLabel="Add Manufacturer"
          ctaHref="/manufacturers/new"
        />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2.5 font-medium">Name</th>
                <th className="px-5 py-2.5 font-medium">Country</th>
                <th className="px-5 py-2.5 font-medium">GMP</th>
                <th className="px-5 py-2.5 font-medium">GMP Expiry</th>
                <th className="px-5 py-2.5 font-medium">NDQAL</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-t border-border hover:bg-border/20">
                  <td className="px-5 py-3">
                    <Link
                      href={`/manufacturers/${m.id}`}
                      className="text-accent hover:underline"
                    >
                      {m.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-muted">{m.country ?? "—"}</td>
                  <td className="px-5 py-3">
                    <GmpBadge status={m.gmp_status} />
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {formatDate(m.gmp_expiry)}
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {m.ndqal_registered ? (
                      <span className="text-success">Registered</span>
                    ) : (
                      "—"
                    )}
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
