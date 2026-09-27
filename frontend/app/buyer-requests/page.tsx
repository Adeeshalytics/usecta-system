"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buyerAdmin, type StaffRequestRow } from "@/lib/buyer";
import { cn } from "@/lib/utils";
import { formatDateTime } from "@/components/portal/format";
import BuyerStatusBadge from "@/components/buyer/BuyerStatusBadge";

const TABS = [
  { value: "new", label: "New" },
  { value: "quoted", label: "Quoted" },
  { value: "accepted", label: "Accepted" },
  { value: "closed", label: "Closed" },
  { value: "", label: "All" },
];
const STAFF_LABEL = { new: "New", quoted: "Quoted", accepted: "Accepted", closed: "Closed" } as const;

export default function BuyerRequests() {
  const [status, setStatus] = useState("new");
  const [rows, setRows] = useState<StaffRequestRow[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  // Now, every 30 s, and when you come back to the tab.
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      buyerAdmin.requests(status || undefined).then((r) => alive && setRows(r)).catch(() => alive && setRows([]));
      buyerAdmin.summary().then((s) => alive && setCounts(s.counts)).catch(() => {});
    };
    setRows(null);
    refresh();
    const t = setInterval(refresh, 30000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status]);

  const count = (v: string) => (v ? counts[v] ?? 0 : Object.values(counts).reduce((a, b) => a + b, 0));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-primary">Buyer Requests</h1>
        <p className="text-sm text-muted">
          What buyers asked for on the buyer portal (portal.usecta.com/buyer). Only USECTA sees these.
        </p>
      </div>
      <div className="inline-flex max-w-full overflow-x-auto whitespace-nowrap rounded-md border border-border p-0.5">
        {TABS.map((t) => (
          <button key={t.label} onClick={() => setStatus(t.value)}
            className={cn("px-3 py-1.5 text-sm rounded transition-colors",
              status === t.value ? "bg-accent/10 text-accent" : "text-muted hover:text-primary")}>
            {t.label}
            {count(t.value) > 0 && (
              <span className={cn("ml-1.5 text-[10px] mono px-1.5 py-0.5 rounded-full",
                status === t.value ? "bg-accent text-white" : "bg-border text-primary")}>{count(t.value)}</span>
            )}
          </button>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="text-left text-muted text-xs uppercase tracking-wide">
              <th className="px-4 py-2.5 font-medium">Request</th>
              <th className="px-4 py-2.5 font-medium">Buyer</th>
              <th className="px-4 py-2.5 font-medium">Items</th>
              <th className="px-4 py-2.5 font-medium">Received</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {!rows ? (
              <tr><td colSpan={5} className="px-4 py-6 text-muted">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 sm:text-center text-muted">No requests here.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-t border-border hover:bg-border/20">
                  <td className="px-4 py-3">
                    <Link href={`/buyer-requests/${r.id}`} className="mono text-accent hover:underline">{r.reference}</Link>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-primary">{r.buyer_name}</div>
                    {r.contact_person && <div className="text-[11px] text-muted">{r.contact_person}</div>}
                  </td>
                  <td className="px-4 py-3 text-primary">
                    {r.items_preview}
                    <span className="text-[11px] text-muted"> · {r.item_count}</span>
                  </td>
                  <td className="px-4 py-3 text-muted whitespace-nowrap">{formatDateTime(r.created_at)}</td>
                  <td className="px-4 py-3"><BuyerStatusBadge status={r.status} label={STAFF_LABEL[r.status]} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
