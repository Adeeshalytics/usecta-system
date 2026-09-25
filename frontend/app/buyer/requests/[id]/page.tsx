"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Download, FileText, Trash2 } from "lucide-react";
import { STATUS_LABEL, buyerApi, usd, type RequestDetail } from "@/lib/buyer";
import { formatDateTime, formatSize } from "@/components/portal/format";
import { formatDate } from "@/lib/utils";
import BuyerStatusBadge from "@/components/buyer/BuyerStatusBadge";

function RequestView() {
  const { id } = useParams() as { id: string };
  const justSent = useSearchParams().get("sent") === "1";
  const router = useRouter();
  const [r, setR] = useState<RequestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    buyerApi.request(id).then(setR).catch((e) => setError(e.message));
  }, [id]);

  if (!r) return <p className={error ? "text-sm text-danger" : "text-sm text-muted"}>{error ?? "Loading…"}</p>;

  const quoted = r.quoted_at != null && r.status !== "new";
  const total = r.items.reduce((s, i) => s + (i.our_price != null && i.quantity != null ? i.our_price * i.quantity : 0), 0);

  async function accept() {
    if (!confirm("Accept USECTA's quote? We'll be in touch to confirm the order.")) return;
    setBusy(true);
    try {
      setR(await buyerApi.accept(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not accept");
    } finally {
      setBusy(false);
    }
  }

  const open = (fid: string) => buyerApi.openFile(fid).catch((e) => setError(e.message));

  return (
    <div className="space-y-5 max-w-4xl">
      <Link href="/buyer/requests" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> My requests
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Request <span className="mono">{r.reference}</span></h1>
          <p className="text-sm text-muted">Sent {formatDateTime(r.created_at)}</p>
        </div>
        <BuyerStatusBadge status={r.status} label={STATUS_LABEL[r.status]} />
      </div>

      {justSent && r.status === "new" && (
        <div className="card p-4 border-success/40 bg-success/5 text-sm text-primary">
          Thank you, your request was sent. USECTA will reply here with a price and the documents you asked for.
          We&apos;ll also email you.
        </div>
      )}
      {r.status === "new" && !justSent && (
        <div className="card p-4 text-sm text-muted">USECTA is preparing your quote. We&apos;ll email you when it&apos;s ready.</div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="text-left text-muted text-xs uppercase tracking-wide">
              <th className="px-4 py-2.5 font-medium">Item</th>
              <th className="px-4 py-2.5 font-medium">Quantity</th>
              <th className="px-4 py-2.5 font-medium">Your target</th>
              {quoted && <th className="px-4 py-2.5 font-medium">USECTA price</th>}
              {quoted && <th className="px-4 py-2.5 font-medium">Lead time</th>}
            </tr>
          </thead>
          <tbody>
            {r.items.map((i) => (
              <tr key={i.id} className="border-t border-border align-top">
                <td className="px-4 py-3">
                  <div className="text-primary">{i.item_name}</div>
                  {i.specification && <div className="text-xs text-muted whitespace-pre-line mt-0.5">{i.specification}</div>}
                  {r.spec_files.filter((f) => f.request_item_id === i.id).map((f) => (
                    <button key={f.id} onClick={() => open(f.id)} className="text-xs text-accent hover:underline block mt-0.5">
                      {f.original_name}
                    </button>
                  ))}
                  {quoted && i.quote_note && <div className="text-xs text-warning mt-1">{i.quote_note}</div>}
                </td>
                <td className="px-4 py-3 mono text-muted whitespace-nowrap">
                  {i.quantity?.toLocaleString("en-US")} {i.unit}
                </td>
                <td className="px-4 py-3 mono text-muted whitespace-nowrap">
                  {i.target_price != null ? `${usd(i.target_price)} / ${i.unit}` : "—"}
                </td>
                {quoted && (
                  <td className="px-4 py-3 mono text-primary font-medium whitespace-nowrap">
                    {i.our_price != null ? `${usd(i.our_price)} / ${i.unit}` : "Not quoted"}
                  </td>
                )}
                {quoted && <td className="px-4 py-3 text-muted">{i.lead_time ?? "—"}</td>}
              </tr>
            ))}
          </tbody>
          {quoted && total > 0 && (
            <tfoot>
              <tr className="border-t-2 border-border">
                <td colSpan={3} className="px-4 py-3 text-right text-xs text-muted uppercase tracking-wide">Total</td>
                <td className="px-4 py-3 mono text-primary font-semibold">{usd(total)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {quoted && (
        <div className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-primary">USECTA&apos;s quote</h2>
            {r.status === "quoted" && (
              <button className="btn-primary" onClick={accept} disabled={busy}>
                <CheckCircle2 size={15} /> Accept quote
              </button>
            )}
            {r.status === "accepted" && (
              <span className="text-sm text-success inline-flex items-center gap-1.5">
                <CheckCircle2 size={15} /> You accepted this quote {formatDateTime(r.accepted_at)}
              </span>
            )}
          </div>
          <div className="text-sm text-muted space-y-1">
            {r.quote_valid_until && <p>Valid until <span className="text-primary">{formatDate(r.quote_valid_until)}</span></p>}
            {r.quote_notes && <p className="text-primary whitespace-pre-line">{r.quote_notes}</p>}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="label !mb-0">Documents</div>
              {r.documents.length > 1 && (
                <button className="text-xs text-accent hover:underline inline-flex items-center gap-1"
                  onClick={() => buyerApi.downloadAll(r.id, `USECTA documents ${r.reference}.zip`).catch((e) => setError(e.message))}>
                  <Download size={13} /> Download all
                </button>
              )}
            </div>
            {r.documents.length === 0 ? (
              <p className="text-sm text-muted">No documents yet.</p>
            ) : (
              r.documents.map((d) => (
                <button key={d.id} onClick={() => open(d.id)}
                  className="w-full flex items-center gap-3 text-left border border-border rounded-md px-3 py-2 hover:border-accent/50">
                  <FileText size={16} className="text-muted shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-primary">{d.doc_label}</span>
                    <span className="block text-xs text-accent truncate">{d.original_name}</span>
                  </span>
                  <span className="text-xs text-muted">{formatSize(d.size_bytes)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <div className="card p-5 grid sm:grid-cols-2 gap-4 text-sm">
        <div>
          <div className="label">Documents you asked for</div>
          <p className="text-primary">
            {r.documents_labels.map((l) => (l === "Other" && r.documents_other ? `Other: ${r.documents_other}` : l)).join(", ") || "—"}
          </p>
        </div>
        <div>
          <div className="label">Payment terms</div>
          <p className="text-primary">{r.payment_terms_label ?? "—"}</p>
        </div>
        {r.notes && (
          <div className="sm:col-span-2">
            <div className="label">Your notes</div>
            <p className="text-primary whitespace-pre-line">{r.notes}</p>
          </div>
        )}
        {r.spec_files.filter((f) => !f.request_item_id).length > 0 && (
          <div className="sm:col-span-2">
            <div className="label">Your files</div>
            {r.spec_files.filter((f) => !f.request_item_id).map((f) => (
              <button key={f.id} onClick={() => open(f.id)} className="text-accent hover:underline block">{f.original_name}</button>
            ))}
          </div>
        )}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="text-xs text-muted hover:text-danger inline-flex items-center gap-1" disabled={busy}
        onClick={async () => {
          if (!confirm(`Delete request ${r.reference}? This can't be undone.`)) return;
          setBusy(true);
          try {
            await buyerApi.remove(r.id);
            router.push("/buyer/requests");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not delete");
            setBusy(false);
          }
        }}>
        <Trash2 size={13} /> Delete this request
      </button>
    </div>
  );
}

export default function BuyerRequestPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
      <RequestView />
    </Suspense>
  );
}
