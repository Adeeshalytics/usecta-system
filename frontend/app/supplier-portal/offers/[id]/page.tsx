"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, Download, FileText, PencilLine, X } from "lucide-react";
import { STAGE2_STATUSES, portalAdmin, type StaffOfferDetail } from "@/lib/portal";
import StaffStage2 from "@/components/portal/StaffStage2";
import { useCurrency } from "@/lib/currency";
import OfferStatusBadge from "@/components/portal/OfferStatusBadge";
import OfferProgress from "@/components/portal/OfferProgress";
import MessageThread from "@/components/portal/MessageThread";
import QuotedPrice from "@/components/shared/QuotedPrice";
import { formatDateTime, formatQty, formatSize } from "@/components/portal/format";

type Action = "accept" | "reject" | "request_changes";

const ACTIONS: { action: Action; label: string; icon: typeof Check; cls: string; needsNote: boolean }[] = [
  { action: "accept", label: "Accept", icon: Check, cls: "bg-success/15 text-success border-success/40", needsNote: false },
  { action: "request_changes", label: "Request changes", icon: PencilLine, cls: "bg-warning/15 text-warning border-warning/40", needsNote: true },
  { action: "reject", label: "Reject", icon: X, cls: "bg-danger/15 text-danger border-danger/40", needsNote: true },
];

export default function ReviewOffer() {
  const { id } = useParams() as { id: string };
  const { money, hist, ccy } = useCurrency();
  const [o, setO] = useState<StaffOfferDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    portalAdmin.offer(id).then(setO).catch((e) => setError(e.message));
  }, [id]);

  if (!o) {
    return <div className={error ? "text-sm text-danger" : "text-sm text-muted"}>{error ?? "Loading…"}</div>;
  }

  const chosen = ACTIONS.find((a) => a.action === action);
  const stage2 = STAGE2_STATUSES.includes(o.status);
  const quotationDocs = o.documents.filter((d) => d.stage === 1);
  const zipName = `${o.tender_reference} item ${o.item_number ?? ""} ${o.supplier_name}.zip`.replace(/[\\/:*?"<>|]/g, "_");

  async function toggleSaq(required: boolean) {
    if (!o) return;
    setBusy(true);
    setError(null);
    try {
      setO(await portalAdmin.setSaqRequired(o.id, required));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update");
    } finally {
      setBusy(false);
    }
  }

  async function markComplete() {
    if (!o || !confirm("Mark this offer complete? The supplier will be notified.")) return;
    setBusy(true);
    setError(null);
    try {
      setO(await portalAdmin.decide(o.id, "complete"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update");
    } finally {
      setBusy(false);
    }
  }

  async function decide() {
    if (!action || !o) return;
    setBusy(true);
    setError(null);
    try {
      setO(await portalAdmin.decide(o.id, action, note.trim() || undefined));
      setAction(null);
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the decision");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/supplier-portal" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> Supplier Portal
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted mono">
            <Link href={`/tenders/${o.tender_id}/portal`} className="hover:text-accent">{o.tender_reference}</Link>
            {" · "}Item #{o.item_number ?? "—"}
          </p>
          <h1 className="text-xl font-semibold text-primary">{o.item_name}</h1>
          {o.matched_item && (
            <p className="text-[11px] text-muted">Price history matched to: {o.matched_item}</p>
          )}
          <p className="text-sm text-muted mt-1">
            {o.supplier_name} · Quantity {formatQty(o.quantity, o.unit)}
          </p>
        </div>
        <OfferStatusBadge status={o.status} />
      </div>

      <div className="card px-4 pt-2 pb-3">
        <OfferProgress
          status={o.status}
          actionNeeded={o.requirements.some((r) => r.document?.review_status === "replace_requested")}
        />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-5">
            <h2 className="text-sm font-medium text-primary mb-4">Offer</h2>
            <dl className="grid sm:grid-cols-3 gap-4 text-sm">
              <Item label="Price (L/C at sight, CIF Colombo)">
                <span className="mono text-primary">
                  <QuotedPrice price={o.unit_price} ttPrice={o.tt_unit_price} currency={o.currency} />
                </span>
                {o.price_unit && <span className="text-muted"> / {o.price_unit}</span>}
              </Item>
              <Item label={`≈ ${ccy}`}>
                <span className="mono">{money(o.price_lkr)}</span>
              </Item>
              {o.spmc && (
                <Item label="Supplied USECTA before">
                  {o.supplied_before == null ? "—" : o.supplied_before ? "Yes" : "No (SAQ needed)"}
                </Item>
              )}
              <Item label="Submitted">{formatDateTime(o.submitted_at)}</Item>
            </dl>
            {o.remarks && (
              <div className="mt-4">
                <div className="label">Remarks</div>
                <p className="text-sm text-primary whitespace-pre-line">{o.remarks}</p>
              </div>
            )}
          </div>

          {stage2 && (
            <div className="card p-5 space-y-3">
              <div>
                <h2 className="text-sm font-medium text-primary">Supporting documents</h2>
                {o.status === "accepted" && o.stage2_missing.length > 0 && (
                  <p className="text-xs text-muted">Waiting for the supplier: {o.stage2_missing.join(", ")}.</p>
                )}
                {o.spmc && (o.status === "accepted" || o.status === "documents_submitted") && (
                  <label className="flex items-center gap-2 text-xs text-muted mt-2">
                    <input type="checkbox" checked={o.saq_required} disabled={busy}
                      onChange={(e) => toggleSaq(e.target.checked)} />
                    Supplier Approval Questionnaire needed (new supplier + manufacturer)
                  </label>
                )}
              </div>
              <StaffStage2
                requirements={o.requirements}
                canReview={o.status === "accepted" || o.status === "documents_submitted"}
                onOpen={(id) => portalAdmin.openDocument(id)}
                onReview={async (docId, act, note) => setO(await portalAdmin.reviewDocument(docId, act, note))}
                onAskSeparately={async (reqId, note) => setO(await portalAdmin.askSeparately(o.id, reqId, note))}
              />
            </div>
          )}

          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-medium text-primary">Quotation documents</h2>
              {o.documents.length > 0 && (
                <button className="btn-ghost !py-1 !px-3 text-xs"
                  onClick={() => portalAdmin.downloadOfferZip(o.id, zipName).catch((e) => setError(e.message))}>
                  <Download size={13} /> Download all (zip)
                </button>
              )}
            </div>
            {quotationDocs.length === 0 && <p className="text-sm text-muted">No documents.</p>}
            {quotationDocs.map((d) => (
              <div key={d.id} className="flex items-center gap-3 text-sm border border-border rounded-md px-3 py-2">
                <FileText size={16} className="text-muted shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-primary">{d.doc_label}</div>
                  <button className="text-xs text-accent hover:underline truncate" onClick={() => portalAdmin.openDocument(d.id)}>
                    {d.original_name ?? d.doc_type}
                  </button>
                </div>
                <span className="text-xs text-muted shrink-0">
                  {formatSize(d.size_bytes)}
                  {d.version > 1 && ` · v${d.version}`} · {formatDateTime(d.uploaded_at)}
                </span>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="px-5 py-3 border-b border-border">
              <h2 className="text-sm font-medium text-primary">
                SPMC history{o.matched_item ? ` for ${o.matched_item}` : " for this item"}
              </h2>
              <p className="text-[11px] text-muted">Staff only; never shown to suppliers.</p>
            </div>
            {o.benchmarks.length === 0 ? (
              <p className="p-5 text-sm text-muted">No past SPMC results for this item.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted text-xs uppercase tracking-wide">
                      <th className="px-5 py-2 font-medium">Tender</th>
                      <th className="px-5 py-2 font-medium">Lowest bid</th>
                      <th className="px-5 py-2 font-medium">≈ {ccy}</th>
                      <th className="px-5 py-2 font-medium">Lowest by</th>
                      <th className="px-5 py-2 font-medium">USECTA bid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.benchmarks.map((b) => (
                      <tr key={b.tender_reference} className="border-t border-border">
                        <td className="px-5 py-2.5 mono text-muted">{b.tender_reference}</td>
                        <td className="px-5 py-2.5 mono">
                          <QuotedPrice price={b.lowest_price} currency={b.lowest_currency} />
                        </td>
                        <td className="px-5 py-2.5 mono text-muted">{hist(b.lowest_price_usd, b.lowest_price_lkr)}</td>
                        <td className="px-5 py-2.5 text-muted">{b.lowest_by ?? "—"}</td>
                        <td className="px-5 py-2.5 mono text-accent">{hist(b.usecta_price_usd, b.usecta_price_lkr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {o.specification && (
            <div className="card p-5">
              <div className="label">Specification sent to suppliers</div>
              <p className="text-sm text-muted whitespace-pre-line">{o.specification}</p>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="card p-5 space-y-3">
            <h2 className="text-sm font-medium text-primary">Decision</h2>
            {o.status === "submitted" ? (
              <>
                <div className="grid grid-cols-1 gap-2">
                  {ACTIONS.map((a) => (
                    <button
                      key={a.action}
                      onClick={() => setAction(a.action)}
                      className={`btn justify-center border ${action === a.action ? a.cls : "border-border text-primary hover:bg-border/50"}`}
                    >
                      <a.icon size={15} /> {a.label}
                    </button>
                  ))}
                </div>
                {chosen?.action === "accept" && o.spmc && (
                  <p className="text-[11px] text-muted pt-2">
                    {o.supplied_before
                      ? "The supplier has supplied USECTA with this manufacturer before, so no SAQ will be asked for."
                      : "New manufacturer for this supplier: the SAQ and its documents will be asked for."}
                  </p>
                )}
                {chosen && (
                  <div className="space-y-2 pt-2">
                    <label className="label">
                      Note to supplier {chosen.needsNote ? "(required)" : "(optional)"}
                    </label>
                    <textarea
                      className="input"
                      rows={4}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={
                        chosen.action === "request_changes"
                          ? "What should the supplier change?"
                          : chosen.action === "reject"
                          ? "Reason for rejecting"
                          : "Next steps (optional)"
                      }
                    />
                    <button className="btn-primary w-full justify-center" onClick={decide}
                      disabled={busy || (chosen.needsNote && !note.trim())}>
                      {busy ? "Saving…" : `Confirm: ${chosen.label}`}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm space-y-2">
                <p className="text-muted">
                  {o.status === "changes_requested"
                    ? "Waiting for the supplier to update and resubmit."
                    : o.status === "accepted"
                    ? "Accepted. Waiting for the supplier's supporting documents."
                    : o.status === "documents_submitted"
                    ? "Review each supporting document. The offer completes when all are approved."
                    : `Decided ${formatDateTime(o.decided_at)}.`}
                </p>
                {o.decision_note && <p className="text-primary whitespace-pre-line">{o.decision_note}</p>}
                {(o.status === "accepted" || o.status === "documents_submitted") && (
                  <button className="btn-ghost w-full justify-center text-xs" disabled={busy} onClick={markComplete}>
                    Mark complete without waiting
                  </button>
                )}
              </div>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
          </div>

          <div className="card p-5 space-y-1 text-sm">
            <div className="label">Supplier</div>
            <p className="text-primary">{o.supplier_name}</p>
            <p className="text-muted">{[o.supplier_contact, o.supplier_country].filter(Boolean).join(" · ") || "—"}</p>
            {o.supplier_email && (
              <a href={`mailto:${o.supplier_email}`} className="text-accent hover:underline block">{o.supplier_email}</a>
            )}
            {o.supplier_phone && <p className="text-muted mono">{o.supplier_phone}</p>}
          </div>

          <MessageThread
            messages={o.messages}
            me="staff"
            canSend
            onSend={async (body) => setO(await portalAdmin.sendMessage(o.id, body))}
          />
        </div>
      </div>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="text-primary">{children}</dd>
    </div>
  );
}
