"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarClock, Package } from "lucide-react";
import { portal, type PortalTenderSummary } from "@/lib/portal";
import CountdownBadge from "@/components/shared/CountdownBadge";
import { formatDateTime } from "@/components/portal/format";

export default function PortalTenders() {
  const [rows, setRows] = useState<PortalTenderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portal.tenders().then(setRows).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="text-sm text-danger">{error}</div>;
  if (!rows) return <div className="text-sm text-muted">Loading…</div>;

  const open = rows.filter((r) => r.is_open);
  const closed = rows.filter((r) => !r.is_open);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-primary">Open tenders</h1>
        <p className="text-sm text-muted">
          Choose a tender to see its items and send offers for the ones you can supply.
        </p>
      </div>
      {open.length === 0 && (
        <div className="card p-8 text-center text-sm text-muted">
          There are no open tenders right now. Please check back soon.
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-4">
        {open.map((t) => (
          <TenderCard key={t.id} t={t} />
        ))}
      </div>
      {closed.length > 0 && (
        <>
          <h2 className="text-sm font-medium text-muted uppercase tracking-widest pt-4">
            Closed
          </h2>
          <div className="grid md:grid-cols-2 gap-4 opacity-70">
            {closed.map((t) => (
              <TenderCard key={t.id} t={t} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TenderCard({ t }: { t: PortalTenderSummary }) {
  return (
    <Link href={`/supplier/tenders/${t.id}`} className="card p-5 space-y-3 hover:border-accent/50 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-medium text-primary">{t.title}</h2>
        <CountdownBadge date={t.deadline} />
      </div>
      {t.intro && <p className="text-sm text-muted line-clamp-3 whitespace-pre-line">{t.intro}</p>}
      <div className="flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <CalendarClock size={14} /> Quotes due {formatDateTime(t.deadline)} (Sri Lanka time)
        </span>
        <span className="inline-flex items-center gap-1">
          <Package size={14} /> {t.item_count} items
        </span>
        {t.my_offer_count > 0 && (
          <span className="text-accent">
            {t.my_offer_count} offer{t.my_offer_count === 1 ? "" : "s"} from you
          </span>
        )}
      </div>
    </Link>
  );
}
