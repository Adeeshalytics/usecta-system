"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { STATUS_LABEL, buyerApi, type RequestSummary } from "@/lib/buyer";
import { formatDateTime } from "@/components/portal/format";
import BuyerStatusBadge from "@/components/buyer/BuyerStatusBadge";

export default function MyRequests() {
  const [rows, setRows] = useState<RequestSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    buyerApi.requests().then(setRows).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-primary">My requests</h1>
        <Link href="/buyer/requests/new" className="btn-primary"><Plus size={15} /> New request</Link>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!rows ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="card p-8 text-center space-y-3">
          <p className="text-primary">No requests yet.</p>
          <p className="text-sm text-muted">Tell us what you need and we&apos;ll reply with our price and documents.</p>
          <Link href="/buyer/requests/new" className="btn-primary inline-flex"><Plus size={15} /> Post your first request</Link>
        </div>
      ) : (
        <div className="card divide-y divide-border">
          {rows.map((r) => (
            <Link key={r.id} href={`/buyer/requests/${r.id}`}
              className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-border/20">
              <span className="mono text-sm text-accent w-16">{r.reference}</span>
              <span className="flex-1 min-w-[200px]">
                <span className="block text-sm text-primary">{r.items_preview}</span>
                <span className="block text-[11px] text-muted">
                  {r.item_count} item{r.item_count === 1 ? "" : "s"} · sent {formatDateTime(r.created_at)}
                </span>
              </span>
              <BuyerStatusBadge status={r.status} label={STATUS_LABEL[r.status]} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
