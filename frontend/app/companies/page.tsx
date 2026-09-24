"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { CompanyRow, CompanyType } from "@/lib/types";
import { cn } from "@/lib/utils";
import EmptyState from "@/components/shared/EmptyState";
import CompanyTypeBadge from "@/components/companies/CompanyTypeBadge";

const FILTERS: { value: CompanyType | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "trader", label: "Traders" },
  { value: "manufacturer", label: "Manufacturers" },
  { value: "agent", label: "Local Agents" },
];

function isCompanyType(v: string | null): v is CompanyType {
  return v === "trader" || v === "manufacturer" || v === "agent";
}

function CompaniesList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const typeParam = params.get("type");
  const type = isCompanyType(typeParam) ? typeParam : undefined;

  const [rows, setRows] = useState<CompanyRow[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api
        .listCompanies({ type, q: q || undefined })
        .then(setRows)
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, type]);

  function setType(v: CompanyType | "") {
    router.replace(v ? `${pathname}?type=${v}` : pathname);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-primary">Companies</h1>
          <p className="text-sm text-muted">
            Traders, manufacturers and local agents seen across tenders and
            quotes.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/traders/new" className="btn-ghost">
            <Plus size={16} /> Add Trader
          </Link>
          <Link href="/manufacturers/new" className="btn-primary">
            <Plus size={16} /> Add Manufacturer
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-md border border-border p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              onClick={() => setType(f.value)}
              className={cn(
                "px-3 py-1.5 text-sm rounded transition-colors",
                (type ?? "") === f.value
                  ? "bg-accent/10 text-accent"
                  : "text-muted hover:text-primary"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1 max-w-md">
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
        {!loading && (
          <span className="text-xs text-muted">{rows.length} companies</span>
        )}
      </div>

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No companies found"
          description="Companies appear here once you upload tender price sheets or add them manually."
        />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2.5 font-medium">Company</th>
                <th className="px-5 py-2.5 font-medium">Type</th>
                <th className="px-5 py-2.5 font-medium">Country</th>
                <th className="px-5 py-2.5 font-medium">Tender bids</th>
                <th className="px-5 py-2.5 font-medium">Times lowest</th>
                <th className="px-5 py-2.5 font-medium">Quotes to USECTA</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr
                  key={`${c.type}-${c.id}`}
                  className="border-t border-border hover:bg-border/20"
                >
                  <td className="px-5 py-3">
                    <Link
                      href={`/companies/${c.type}/${c.id}`}
                      className="text-accent hover:underline"
                    >
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-5 py-3">
                    <CompanyTypeBadge type={c.type} />
                  </td>
                  <td className="px-5 py-3 text-muted">{c.country ?? "—"}</td>
                  <td className="px-5 py-3 mono text-primary">{c.bid_count}</td>
                  <td className="px-5 py-3 mono text-success">
                    {c.lowest_count}
                  </td>
                  <td className="px-5 py-3 mono text-muted">
                    {c.type === "trader" ? c.quote_count : "—"}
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

export default function CompaniesPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted">Loading…</div>}>
      <CompaniesList />
    </Suspense>
  );
}
