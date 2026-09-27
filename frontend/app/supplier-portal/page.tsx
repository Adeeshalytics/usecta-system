"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileSignature, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { Tender } from "@/lib/types";
import { portalAdmin, type PortalSummary, type StaffOfferRow } from "@/lib/portal";
import { useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import OfferStatusBadge from "@/components/portal/OfferStatusBadge";
import QuotedPrice from "@/components/shared/QuotedPrice";
import { formatDateTime } from "@/components/portal/format";

const TABS = [
  { value: "submitted", label: "New offers" },
  { value: "documents_submitted", label: "Documents to review" },
  { value: "changes_requested", label: "Changes requested" },
  { value: "accepted", label: "Awaiting documents" },
  { value: "complete", label: "Complete" },
  { value: "rejected", label: "Rejected" },
  { value: "", label: "All" },
];

function ReviewQueue() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const status = params.get("status") ?? "submitted";
  const tenderId = params.get("tender") ?? "";
  const { money, ccy } = useCurrency();

  const [rows, setRows] = useState<StaffOfferRow[] | null>(null);
  const [summary, setSummary] = useState<PortalSummary | null>(null);
  const [tenders, setTenders] = useState<Tender[]>([]);

  useEffect(() => {
    api.listTenders().then(setTenders).catch(() => {});
  }, []);

  // Offers + counts: now, every 30 s, and whenever you come back to the tab.
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      portalAdmin.offers({ status, tender_id: tenderId })
        .then((r) => alive && setRows(r)).catch(() => alive && setRows((prev) => prev ?? []));
      portalAdmin.summary(tenderId || undefined).then((s) => alive && setSummary(s)).catch(() => {});
    };
    setRows(null);
    refresh();
    const timer = setInterval(refresh, 30000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status, tenderId]);

  const count = (value: string) =>
    value ? summary?.counts?.[value] ?? 0 : Object.values(summary?.counts ?? {}).reduce((a, b) => a + b, 0);

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "status" && !value) next.set("status", "");
    router.replace(`${pathname}?${next.toString()}`);
  }

  const published = tenders.filter((t) => t.published_to_portal);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-primary">Supplier Portal</h1>
          <p className="text-sm text-muted">
            Offers suppliers have submitted through the portal. Publish a tender from its page
            (Tenders → a tender → Supplier Portal).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/supplier-portal/samples" className="btn-ghost">
            <FileSignature size={16} /> Sample documents
          </Link>
          <Link href="/supplier-portal/suppliers" className="btn-ghost">
            <Users size={16} /> Suppliers{summary ? ` (${summary.suppliers})` : ""}
          </Link>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-3 gap-4">
          <Stat value={summary.awaiting_review} label="Awaiting review" tone="text-accent" />
          <Stat value={summary.published_tenders} label="Published tenders" />
          <Stat value={summary.suppliers} label="Registered suppliers" />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex max-w-full overflow-x-auto whitespace-nowrap rounded-md border border-border p-0.5">
          {TABS.map((t) => (
            <button
              key={t.label}
              onClick={() => setParam("status", t.value)}
              className={cn(
                "px-3 py-1.5 text-sm rounded transition-colors",
                status === t.value ? "bg-accent/10 text-accent" : "text-muted hover:text-primary"
              )}
            >
              {t.label}
              {summary && count(t.value) > 0 && (
                <span className={cn("ml-1.5 text-[10px] mono px-1.5 py-0.5 rounded-full",
                  status === t.value ? "bg-accent text-white" : "bg-border text-primary")}>
                  {count(t.value)}
                </span>
              )}
            </button>
          ))}
        </div>
        <select className="input max-w-[240px]" value={tenderId} onChange={(e) => setParam("tender", e.target.value)}>
          <option value="">All tenders</option>
          {tenders.map((t) => (
            <option key={t.id} value={t.id}>
              {t.reference}
            </option>
          ))}
        </select>
      </div>

      {!rows ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : rows.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">
          No offers here.
          {published.length === 0 && " No tender is published to the portal yet."}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-4 py-2.5 font-medium">Tender / item</th>
                <th className="px-4 py-2.5 font-medium">Supplier</th>
                <th className="px-4 py-2.5 font-medium">Quoted</th>
                <th className="px-4 py-2.5 font-medium">≈ {ccy}</th>
                <th className="px-4 py-2.5 font-medium">Docs</th>
                <th className="px-4 py-2.5 font-medium">Submitted</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border hover:bg-border/20 align-top">
                  <td className="px-4 py-3 cell-wrap">
                    <Link href={`/supplier-portal/offers/${r.id}`} className="text-accent hover:underline">
                      <span className="mono text-xs text-muted mr-1">#{r.item_number ?? "—"}</span>
                      {r.item_name}
                    </Link>
                    <div className="text-xs text-muted mono">{r.tender_reference}</div>
                  </td>
                  <td className="px-4 py-3 text-primary">{r.supplier_name}</td>
                  <td className="px-4 py-3 mono whitespace-nowrap">
                    <QuotedPrice price={r.unit_price} ttPrice={r.tt_unit_price} currency={r.currency} />
                  </td>
                  <td className="px-4 py-3 mono text-muted whitespace-nowrap">{money(r.price_lkr)}</td>
                  <td className="px-4 py-3 mono text-muted">
                    {r.document_count}
                    {r.message_count > 0 && <span className="ml-2 text-accent">✉ {r.message_count}</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">{formatDateTime(r.submitted_at)}</td>
                  <td className="px-4 py-3">
                    <OfferStatusBadge status={r.status} />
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

function Stat({ value, label, tone = "text-primary" }: { value: number; label: string; tone?: string }) {
  return (
    <div className="card p-5">
      <div className={`text-2xl font-semibold mono ${tone}`}>{value}</div>
      <div className="text-xs text-muted mt-1">{label}</div>
    </div>
  );
}

export default function SupplierPortalPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted">Loading…</div>}>
      <ReviewQueue />
    </Suspense>
  );
}
