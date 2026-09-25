"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Circle, Download, FileText, Trash2, Upload } from "lucide-react";
import {
  DOC_LABEL,
  STAGE2_STATUSES,
  portal,
  type OfferDetail,
  type OfferDocument,
  type OfferFields,
} from "@/lib/portal";
import SupportingDocuments from "@/components/portal/SupportingDocuments";
import OfferStatusBadge from "@/components/portal/OfferStatusBadge";
import OfferProgress from "@/components/portal/OfferProgress";
import MessageThread from "@/components/portal/MessageThread";
import { formatDateTime, formatPrice, formatQty, formatSize } from "@/components/portal/format";
import { cn } from "@/lib/utils";

// Suppliers quote one price on fixed terms (USD per kg, L/C at sight, CIF
// Colombo); the offer is created with those terms already set.
const FIELDS = ["unit_price", "remarks", "supplied_before"] as const;

type Form = Record<(typeof FIELDS)[number], string>;

function toForm(o: OfferDetail): Form {
  return Object.fromEntries(FIELDS.map((k) => [k, o[k] == null ? "" : String(o[k])])) as Form;
}

function fromForm(f: Form): Partial<OfferFields> {
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const str = (v: string) => (v.trim() === "" ? null : v.trim());
  return {
    unit_price: num(f.unit_price),
    remarks: str(f.remarks),
    supplied_before: f.supplied_before === "" ? null : f.supplied_before === "true",
  };
}

const STATUS_NOTE: Record<string, { tone: string; text: string }> = {
  draft: { tone: "border-border", text: "Draft — only you can see this offer until you submit it." },
  submitted: { tone: "border-accent/40 bg-accent/5", text: "Submitted. USECTA is reviewing your offer." },
  changes_requested: {
    tone: "border-warning/40 bg-warning/5",
    text: "USECTA asked for changes. Update the offer or documents and submit it again.",
  },
  accepted: {
    tone: "border-success/40 bg-success/5",
    text: "Accepted. Please upload the supporting documents below and submit them to USECTA.",
  },
  rejected: { tone: "border-danger/40 bg-danger/5", text: "This offer was not accepted." },
  documents_submitted: {
    tone: "border-accent/40 bg-accent/5",
    text: "Supporting documents submitted. USECTA is reviewing them.",
  },
  complete: {
    tone: "border-success/40 bg-success/5",
    text: "Complete. All required documents have been approved. Thank you.",
  },
};

export default function PortalOffer() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const [o, setO] = useState<OfferDetail | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Replaces both the offer and the form (initial load, save, submit).
  function load(next: OfferDetail) {
    setO(next);
    setForm(toForm(next));
  }

  // Refreshes documents/messages/status but keeps any unsaved form edits.
  function refresh(next: OfferDetail) {
    setO(next);
  }

  useEffect(() => {
    portal.offer(id).then(load).catch((e) => setError(e.message));
  }, [id]);

  if (!o || !form) {
    return <div className={error ? "text-sm text-danger" : "text-sm text-muted"}>{error ?? "Loading…"}</div>;
  }

  const dirty = FIELDS.some((k) => form[k] !== (o[k] == null ? "" : String(o[k])));
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setSaved(false);
    setForm({ ...form, [k]: e.target.value });
  };

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  const save = () =>
    run("save", async () => {
      load(await portal.updateOffer(o.id, fromForm(form)));
      setSaved(true);
    });

  const submit = () =>
    run("submit", async () => {
      if (dirty) await portal.updateOffer(o.id, fromForm(form));
      load(await portal.submitOffer(o.id));
    });

  const remove = () =>
    run("delete", async () => {
      if (!confirm("Delete this draft offer?")) return;
      await portal.deleteOffer(o.id);
      router.push(`/supplier/tenders/${o.tender_id}`);
    });

  const upload = (docType: string, file: File) =>
    run(`upload-${docType}`, async () => refresh(await portal.uploadDocument(o.id, docType, file)));

  const deleteDoc = (docId: string) =>
    run(`del-${docId}`, async () => refresh(await portal.deleteDocument(o.id, docId)));

  const uploadRequirement = (requirementId: string, file: File) =>
    run(`req-${requirementId}`, async () =>
      refresh(await portal.uploadRequirementDocument(o.id, requirementId, file))
    );

  const setIncludedInSaq = (requirementId: string, included: boolean) =>
    run(`saq-${requirementId}`, async () =>
      refresh(await portal.setIncludedInSaq(o.id, requirementId, included))
    );

  const submitDocuments = () =>
    run("submit-docs", async () => refresh(await portal.submitDocuments(o.id)));

  const stage2 = STAGE2_STATUSES.includes(o.status);
  const replacementNeeded = o.requirements.some((r) => r.document?.review_status === "replace_requested");
  const generalSamples = o.samples.filter((s) => !s.doc_type);
  const downloadSamples = () =>
    portal
      .downloadSamples(o.id, `USECTA sample documents - item ${o.item_number ?? ""}.zip`)
      .catch((e) => setError(e.message));
  const stage1Docs = o.documents.filter((d) => d.stage === 1);

  const checklist = [
    { label: "Unit price", ok: !!form.unit_price },
    ...(o.asks_supplied_before
      ? [{ label: "Supplied USECTA before? answered", ok: form.supplied_before !== "" }]
      : []),
    { label: DOC_LABEL.COA, ok: !o.missing_documents.includes("COA") },
    { label: DOC_LABEL.QUOTATION, ok: !o.missing_documents.includes("QUOTATION") },
  ];
  const ready = checklist.every((c) => c.ok);
  const note = STATUS_NOTE[o.status];
  const ro = !o.can_edit;

  return (
    <div className="space-y-6">
      <Link href={`/supplier/tenders/${o.tender_id}`} className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> {o.tender_title}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted mono">Item #{o.item_number ?? "—"}</p>
          <h1 className="text-xl font-semibold text-primary">{o.item_name}</h1>
          <p className="text-sm text-muted mt-1">
            Quantity {formatQty(o.quantity, o.unit)} · Quotes due {formatDateTime(o.deadline)}
          </p>
        </div>
        <OfferStatusBadge status={o.status} />
      </div>

      <div className="card px-4 pt-2 pb-3">
        <OfferProgress status={o.status} actionNeeded={replacementNeeded} />
      </div>

      <div className={cn("card p-4 text-sm text-primary", note.tone)}>
        {note.text}
        {o.decision_note && (
          <p className="mt-2 whitespace-pre-line">
            <span className="text-muted">Note from USECTA: </span>
            {o.decision_note}
          </p>
        )}
        {o.status === "draft" && !o.can_edit && (
          <p className="mt-2 text-warning">The deadline has passed, so this draft can no longer be submitted.</p>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {stage2 && (
            <div className="card p-5 space-y-3">
              <h2 className="text-sm font-medium text-primary">Supporting documents</h2>
              <p className="text-xs text-muted">
                PDF, JPG or PNG, up to 20 MB each. Replacing a file keeps the earlier version on record.
              </p>
              {o.samples.length > 0 && o.status !== "complete" && (
                <div className="rounded-md border border-accent/30 bg-accent/5 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm text-primary">Sample letters and forms</div>
                      <p className="text-xs text-muted">
                        Download them all at once, fill them in, then upload each document below.
                      </p>
                    </div>
                    <button className="btn-ghost !py-1 !px-3 text-xs" onClick={downloadSamples}>
                      <Download size={13} /> Download all samples ({o.samples.length})
                    </button>
                  </div>
                  {generalSamples.length > 0 && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {generalSamples.map((s) => (
                        <button key={s.id} className="text-xs text-accent hover:underline inline-flex items-center gap-1"
                          onClick={() => portal.openReference(s).catch((e) => setError(e.message))}>
                          <FileText size={12} /> {s.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <SupportingDocuments
                requirements={o.requirements}
                samples={o.samples}
                onOpenSample={(s) => portal.openReference(s).catch((e) => setError(e.message))}
                canUpload={o.can_upload_documents}
                busy={busy}
                onUpload={uploadRequirement}
                onOpen={(id) => portal.openDocument(id)}
                onIncludedInSaq={setIncludedInSaq}
              />
            </div>
          )}

          {o.specification && (
            <div className="card p-5">
              <div className="label">Specification</div>
              <p className="text-sm text-muted whitespace-pre-line">{o.specification}</p>
            </div>
          )}

          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-medium text-primary">Your quotation</h2>
            <div>
              <label className="label">Unit price (USD per kg) *</label>
              <div className="flex items-center gap-2 max-w-xs">
                <span className="text-sm text-muted mono">USD</span>
                <input className="input mono" type="number" min="0" step="any" value={form.unit_price}
                  onChange={set("unit_price")} disabled={ro} placeholder="0.00" />
                <span className="text-sm text-muted whitespace-nowrap">/ kg</span>
              </div>
              <p className="text-xs text-muted mt-1">L/C at sight · CIF Colombo, Sri Lanka</p>
            </div>
            <Field label="Remarks (optional)">
              <textarea className="input" rows={3} value={form.remarks} onChange={set("remarks")} disabled={ro} maxLength={4000} />
            </Field>
            {o.asks_supplied_before && (
            <div className="border border-border rounded-md p-3 space-y-2">
              <div className="text-sm text-primary">
                Have you supplied USECTA with this manufacturer&apos;s product before? <span className="text-danger">*</span>
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                {[["true", "Yes"], ["false", "No, this manufacturer is new to USECTA"]].map(([v, text]) => (
                  <label key={v} className="flex items-center gap-2 text-primary">
                    <input type="radio" name="supplied_before" value={v} checked={form.supplied_before === v}
                      onChange={set("supplied_before")} disabled={ro} />
                    {text}
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted">
                If not, we will ask for a Supplier Approval Questionnaire (SAQ) with its supporting documents once
                your offer is accepted.
              </p>
            </div>
            )}
            {!ro && (
              <div className="flex items-center gap-3">
                <button className="btn-ghost" onClick={save} disabled={!dirty || busy !== null}>
                  {busy === "save" ? "Saving…" : "Save"}
                </button>
                {saved && !dirty && <span className="text-xs text-success">Saved</span>}
              </div>
            )}
          </div>

          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-medium text-primary">
              {stage2 ? "Quotation documents" : "Documents"}
            </h2>
            <p className="text-xs text-muted">PDF, JPG or PNG, up to 20 MB each. Uploading again replaces the current file.</p>
            {(["COA", "QUOTATION", "OTHER"] as const).map((type) => (
              <DocSlot
                key={type}
                type={type}
                required={type !== "OTHER"}
                docs={stage1Docs.filter((d) => d.doc_type === type)}
                canUpload={!ro}
                canDelete={o.status === "draft" && !ro}
                busy={busy}
                onUpload={(f) => upload(type, f)}
                onDelete={deleteDoc}
              />
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {!ro && (
            <div className="card p-5 space-y-4">
              <h2 className="text-sm font-medium text-primary">
                {o.status === "changes_requested" ? "Resubmit" : "Submit"} to USECTA
              </h2>
              <ul className="space-y-2">
                {checklist.map((c) => (
                  <li key={c.label} className="flex items-center gap-2 text-sm">
                    {c.ok ? <CheckCircle2 size={16} className="text-success" /> : <Circle size={16} className="text-muted" />}
                    <span className={c.ok ? "text-primary" : "text-muted"}>{c.label}</span>
                  </li>
                ))}
              </ul>
              <button className="btn-primary w-full justify-center" onClick={submit} disabled={!ready || busy !== null}>
                {busy === "submit" ? "Submitting…" : o.status === "changes_requested" ? "Resubmit offer" : "Submit offer"}
              </button>
              {o.status === "draft" && (
                <button className="text-xs text-danger hover:underline inline-flex items-center gap-1" onClick={remove}>
                  <Trash2 size={13} /> Delete draft
                </button>
              )}
            </div>
          )}
          {o.status === "accepted" && o.requirements.length > 0 && (
            <div className="card p-5 space-y-4">
              <h2 className="text-sm font-medium text-primary">Submit documents to USECTA</h2>
              <ul className="space-y-2">
                {o.requirements.filter((r) => r.required).map((r) => {
                  const ok = !o.stage2_missing.includes(r.label);
                  return (
                    <li key={r.id} className="flex items-center gap-2 text-sm">
                      {ok ? <CheckCircle2 size={16} className="text-success" /> : <Circle size={16} className="text-muted" />}
                      <span className={ok ? "text-primary" : "text-muted"}>{r.label}</span>
                    </li>
                  );
                })}
              </ul>
              <button className="btn-primary w-full justify-center" onClick={submitDocuments}
                disabled={o.stage2_missing.length > 0 || busy !== null}>
                {busy === "submit-docs" ? "Submitting…" : "Submit documents"}
              </button>
            </div>
          )}
          {ro && (
            <div className="card p-5 space-y-2 text-sm">
              <div className="label">Summary</div>
              <p className="mono text-primary">{formatPrice(o.unit_price, o.currency)} / {o.price_unit ?? "kg"}
                <span className="block text-xs text-muted font-sans">L/C at sight · CIF Colombo, Sri Lanka</span>
              </p>
              <p className="text-muted">Submitted {formatDateTime(o.submitted_at)}</p>
              {o.decided_at && <p className="text-muted">Decided {formatDateTime(o.decided_at)}</p>}
            </div>
          )}
          {error && <p className="text-sm text-danger">{error}</p>}
          <MessageThread
            messages={o.messages}
            me="supplier"
            canSend={o.status !== "draft"}
            disabledReason="You can message USECTA once the offer is submitted."
            onSend={async (body) => refresh(await portal.sendMessage(o.id, body))}
          />
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

function DocSlot({
  type,
  required,
  docs,
  canUpload,
  canDelete,
  busy,
  onUpload,
  onDelete,
}: {
  type: string;
  required: boolean;
  docs: OfferDocument[];
  canUpload: boolean;
  canDelete: boolean;
  busy: string | null;
  onUpload: (f: File) => void;
  onDelete: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="border border-border rounded-md p-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm text-primary">
          {DOC_LABEL[type]} {required && <span className="text-danger">*</span>}
        </div>
        {canUpload && (
          <>
            <button className="btn-ghost !py-1 !px-3 text-xs" disabled={busy !== null} onClick={() => input.current?.click()}>
              <Upload size={13} />
              {busy === `upload-${type}` ? "Uploading…" : docs.length && type !== "OTHER" ? "Replace" : "Upload"}
            </button>
            <input
              ref={input}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.target.value = "";
              }}
            />
          </>
        )}
      </div>
      {docs.length === 0 ? (
        <p className="text-xs text-muted">Not uploaded yet.</p>
      ) : (
        docs.map((d) => (
          <div key={d.id} className="flex items-center gap-2 text-xs">
            <FileText size={14} className="text-muted shrink-0" />
            <button className="text-accent hover:underline truncate" onClick={() => portal.openDocument(d.id)}>
              {d.original_name ?? d.doc_type}
            </button>
            <span className="text-muted shrink-0">
              {formatSize(d.size_bytes)}
              {d.version > 1 && ` · v${d.version}`}
            </span>
            {canDelete && (
              <button className="ml-auto text-muted hover:text-danger" title="Remove" onClick={() => onDelete(d.id)}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
        ))
      )}
    </div>
  );
}
