"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { bidsApi, lkr, type BidTenderSummary } from "@/lib/bids";
import { formatDate } from "@/lib/utils";
import CountdownBadge from "@/components/shared/CountdownBadge";
import { TenderTypeTag } from "@/components/tenders/TenderType";

export default function MyBids() {
  const [rows, setRows] = useState<BidTenderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    bidsApi.list().then(setRows).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-primary">My Bids</h1>
        <p className="text-sm text-muted">
          Work out USECTA&apos;s bid price for each tender item: supplier price + our margin, compared with
          the previous tender&apos;s lowest.
        </p>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[860px]">
          <thead>
            <tr className="text-left text-muted text-xs uppercase tracking-wide">
              <th className="px-5 py-2.5 font-medium">Tender</th>
              <th className="px-5 py-2.5 font-medium">Closing</th>
              <th className="px-5 py-2.5 font-medium text-right">Priced</th>
              <th className="px-5 py-2.5 font-medium text-right">Bidding on</th>
              <th className="px-5 py-2.5 font-medium text-right">Our commission</th>
              <th className="px-5 py-2.5 font-medium text-right">Bid bonds</th>
            </tr>
          </thead>
          <tbody>
            {!rows ? (
              <tr><td colSpan={6} className="px-5 py-6 text-muted">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-6 text-muted">No tenders with items yet.</td></tr>
            ) : (
              rows.map((t) => (
                <tr key={t.tender_id} className="border-t border-border hover:bg-border/20">
                  <td className="px-5 py-3">
                    <Link href={`/bids/${t.tender_id}`} className="mono text-accent hover:underline">
                      {t.reference}
                    </Link>
                    <TenderTypeTag type={t.tender_type} className="ml-2" />
                    <div className="text-[11px] text-muted capitalize">
                      {t.title ?? ""}{t.title ? " · " : ""}{t.status}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-muted">
                    <div>{formatDate(t.closing_date)}</div>
                    {t.status === "active" && <CountdownBadge date={t.closing_date} />}
                  </td>
                  <td className="px-5 py-3 text-right mono text-muted">{t.totals.priced} / {t.totals.items}</td>
                  <td className="px-5 py-3 text-right mono text-primary">{t.totals.bidding}</td>
                  <td className="px-5 py-3 text-right mono text-success">{lkr(t.totals.commission_lkr)}</td>
                  <td className="px-5 py-3 text-right mono text-primary">
                    {t.tender_type === "private" ? <span className="text-muted">—</span> : lkr(t.totals.bid_bond_lkr)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
