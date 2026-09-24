"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { portal, type Offer, type OfferStatus } from "@/lib/portal";
import OfferStatusBadge from "@/components/portal/OfferStatusBadge";
import { formatDateTime, formatPrice } from "@/components/portal/format";

const GROUPS: { title: string; statuses: OfferStatus[] }[] = [
  // "accepted" needs the supplier to upload supporting documents.
  { title: "Action needed", statuses: ["changes_requested", "accepted", "draft"] },
  { title: "Under review", statuses: ["submitted", "documents_submitted"] },
  { title: "Complete", statuses: ["complete"] },
  { title: "Not accepted", statuses: ["rejected"] },
];

export default function MyOffers() {
  const [rows, setRows] = useState<Offer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portal.offers().then(setRows).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="text-sm text-danger">{error}</div>;
  if (!rows) return <div className="text-sm text-muted">Loading…</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-primary">My offers</h1>
        <p className="text-sm text-muted">Every offer your company has started, across all tenders.</p>
      </div>
      {rows.length === 0 && (
        <div className="card p-8 text-center text-sm text-muted">
          You have no offers yet.{" "}
          <Link href="/supplier/tenders" className="text-accent hover:underline">Browse open tenders</Link>
        </div>
      )}
      {GROUPS.map((g) => {
        const list = rows.filter((r) => g.statuses.includes(r.status));
        if (!list.length) return null;
        return (
          <section key={g.title} className="space-y-2">
            <h2 className="text-sm font-medium text-muted uppercase tracking-widest">
              {g.title} ({list.length})
            </h2>
            <div className="card divide-y divide-border">
              {list.map((o) => (
                <Link key={o.id} href={`/supplier/offers/${o.id}`}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-border/20">
                  <div className="flex-1 min-w-[220px]">
                    <div className="text-sm text-primary">
                      <span className="text-xs text-muted mono mr-2">#{o.item_number ?? "—"}</span>
                      {o.item_name}
                    </div>
                    <div className="text-xs text-muted">
                      {o.tender_title}
                      {o.manufacturer_name && ` · ${o.manufacturer_name}`}
                    </div>
                  </div>
                  <span className="mono text-sm text-primary">{formatPrice(o.unit_price, o.currency)}</span>
                  <span className="text-xs text-muted w-36 text-right">Updated {formatDateTime(o.updated_at)}</span>
                  <OfferStatusBadge status={o.status} />
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
