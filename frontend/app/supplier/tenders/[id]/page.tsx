"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronRight, FileText, Plus, Search } from "lucide-react";
import { portal, type PortalTenderDetail } from "@/lib/portal";
import CountdownBadge from "@/components/shared/CountdownBadge";
import OfferStatusBadge from "@/components/portal/OfferStatusBadge";
import OfferProgress from "@/components/portal/OfferProgress";
import { formatDateTime, formatPrice, formatQty, formatSize } from "@/components/portal/format";

export default function PortalTender() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const [t, setT] = useState<PortalTenderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState<string | null>(null);

  useEffect(() => {
    portal.tender(id).then(setT).catch((e) => setError(e.message));
  }, [id]);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!t || !needle) return t?.items ?? [];
    return t.items.filter((i) =>
      `${i.name} ${i.specification ?? ""}`.toLowerCase().includes(needle)
    );
  }, [t, q]);

  async function makeOffer(itemId: string) {
    setCreating(itemId);
    setError(null);
    try {
      const offer = await portal.createOffer(itemId);
      router.push(`/supplier/offers/${offer.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start an offer");
      setCreating(null);
    }
  }

  function toggle(itemId: string) {
    const next = new Set(open);
    if (next.has(itemId)) next.delete(itemId);
    else next.add(itemId);
    setOpen(next);
  }

  if (!t) {
    return <div className={error ? "text-sm text-danger" : "text-sm text-muted"}>{error ?? "Loading…"}</div>;
  }

  return (
    <div className="space-y-6">
      <Link href="/supplier/tenders" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> All tenders
      </Link>

      <div className="card p-5 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-xl font-semibold text-primary">{t.title}</h1>
          <CountdownBadge date={t.deadline} />
        </div>
        <p className="text-sm text-muted">
          Quotations due <span className="text-primary">{formatDateTime(t.deadline)}</span> (Sri Lanka time) ·{" "}
          {t.item_count} items
        </p>
        {t.references.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <div className="label">Reference documents</div>
            <div className="flex flex-wrap gap-2">
              {t.references.map((r) => (
                <button key={r.id} onClick={() => portal.openReference(r).catch((e) => setError(e.message))}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-border text-sm text-accent hover:border-accent/50">
                  <FileText size={14} className="shrink-0" />
                  {r.title}
                  <span className="text-xs text-muted">{formatSize(r.size_bytes)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {t.intro && <p className="text-sm text-primary whitespace-pre-line pt-2">{t.intro}</p>}
        {!t.is_open && (
          <p className="text-sm text-warning pt-2">
            This tender is closed for new offers. You can still follow up on offers you already sent.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Search items or specifications…" value={q}
            onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="text-xs text-muted">{items.length} shown</span>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}

      <div className="card divide-y divide-border">
        {items.map((i) => {
          const expanded = open.has(i.id);
          return (
            <div key={i.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-start gap-3">
                <button onClick={() => toggle(i.id)} className="flex-1 min-w-[240px] text-left flex gap-3">
                  <span className="text-muted mt-0.5">
                    {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                  <span>
                    <span className="text-xs text-muted mono mr-2">#{i.item_number ?? "—"}</span>
                    <span className="text-sm font-medium text-primary">{i.name}</span>
                    <span className="block text-xs text-muted mt-0.5">
                      Quantity: <span className="mono">{formatQty(i.quantity, i.unit)}</span>
                    </span>
                  </span>
                </button>
                {t.is_open && (
                  <button className="btn-primary" disabled={creating === i.id} onClick={() => makeOffer(i.id)}>
                    <Plus size={15} /> {i.my_offers.length ? "Another offer" : "Make an offer"}
                  </button>
                )}
              </div>
              {expanded && (
                <div className="ml-7 text-sm text-muted whitespace-pre-line bg-bg border border-border rounded-md p-3">
                  {i.specification || "No additional specification."}
                </div>
              )}
              {i.my_offers.length > 0 && (
                <div className="ml-7 space-y-2">
                  {i.my_offers.map((o) => (
                    <Link key={o.id} href={`/supplier/offers/${o.id}`}
                      className="block rounded-md border border-border px-3 py-2 hover:border-accent/50">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted">Your offer</span>
                        <span className="mono text-primary">{formatPrice(o.unit_price, o.currency)}</span>
                        {o.manufacturer_name && <span className="text-muted">{o.manufacturer_name}</span>}
                        <span className="ml-auto"><OfferStatusBadge status={o.status} /></span>
                      </div>
                      <OfferProgress status={o.status} size="sm" className="mt-1 max-w-xl" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {items.length === 0 && <div className="p-6 text-sm text-muted">No items match your search.</div>}
      </div>
    </div>
  );
}
