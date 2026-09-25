"use client";

import { useRef } from "react";
import { CheckCircle2, Circle, FileSignature, FileText, RotateCcw, Upload } from "lucide-react";
import type { OfferDocument, ReferenceDoc, RequirementStatus } from "@/lib/portal";
import { cn } from "@/lib/utils";
import { formatDateTime, formatSize } from "./format";

const REVIEW: Record<OfferDocument["review_status"], { label: string; cls: string }> = {
  pending: { label: "Waiting for review", cls: "text-muted" },
  approved: { label: "Approved", cls: "text-success" },
  replace_requested: { label: "Replacement needed", cls: "text-warning" },
};

type Handlers = {
  canUpload: boolean;
  busy: string | null;
  onUpload: (requirementId: string, file: File) => void;
  onOpen: (docId: string) => void;
  onIncludedInSaq: (requirementId: string, included: boolean) => void;
  /** Sample letters / blank forms, matched to documents by type. */
  samples?: ReferenceDoc[];
  onOpenSample?: (sample: ReferenceDoc) => void;
};

/** Stage 2 checklist for the supplier: the SAQ with its parts grouped under it,
 *  then the other documents. */
export default function SupportingDocuments({
  requirements,
  ...handlers
}: { requirements: RequirementStatus[] } & Handlers) {
  if (requirements.length === 0) {
    return <p className="text-sm text-muted">USECTA has not asked for further documents for this tender.</p>;
  }
  const saq = requirements.find((r) => r.doc_type === "SAQ");
  const parts = requirements.filter((r) => r.saq_part);
  const others = requirements.filter((r) => r.doc_type !== "SAQ" && !r.saq_part);
  const saqUploaded = !!saq?.document && saq.document.review_status !== "replace_requested";

  return (
    <div className="space-y-2">
      {saq && (
        <div className="border border-border rounded-md p-3 space-y-2 bg-bg/40">
          <Row r={saq} {...handlers} />
          {parts.length > 0 && (
            <div className="pl-4 border-l border-border space-y-2">
              <p className="text-xs text-muted">
                These are part of the SAQ. If a document is already attached inside your SAQ file, tick
                &ldquo;Included in the SAQ&rdquo;; otherwise upload it separately.
              </p>
              {parts.map((r) => (
                <Row key={r.id} r={r} saqUploaded={saqUploaded} {...handlers} />
              ))}
            </div>
          )}
        </div>
      )}
      {others.map((r) => (
        <Row key={r.id} r={r} {...handlers} />
      ))}
    </div>
  );
}

function Row({
  r,
  saqUploaded,
  canUpload,
  busy,
  onUpload,
  onOpen,
  onIncludedInSaq,
  samples = [],
  onOpenSample,
}: { r: RequirementStatus; saqUploaded?: boolean } & Handlers) {
  const input = useRef<HTMLInputElement>(null);
  const mySamples = samples.filter((s) => s.doc_type === r.doc_type);
  const d = r.document;
  const locked = d?.review_status === "approved";
  const covered = r.included_in_saq;
  const done = covered ? !!saqUploaded : !!d && d.review_status !== "replace_requested";
  const review = d ? REVIEW[d.review_status] : null;

  return (
    <div className={cn("border rounded-md p-3 space-y-1.5",
      d?.review_status === "replace_requested" ? "border-warning/50" : "border-border")}>
      <div className="flex flex-wrap items-center gap-3">
        {done ? (
          <CheckCircle2 size={16} className={locked ? "text-success" : "text-accent"} />
        ) : (
          <Circle size={16} className="text-muted" />
        )}
        <div className="flex-1 text-sm text-primary min-w-[200px]">
          {r.label}
          {r.required ? <span className="text-danger"> *</span> : <span className="text-xs text-muted"> (optional)</span>}
          {mySamples.map((s) => (
            <button key={s.id} onClick={() => onOpenSample?.(s)} title={s.title}
              className="ml-2 inline-flex items-center gap-1 text-xs text-accent hover:underline">
              <FileSignature size={12} /> {mySamples.length > 1 ? s.title : "Sample"}
            </button>
          ))}
        </div>
        {r.saq_part && canUpload && !d && (
          <label className="flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={covered} disabled={busy !== null}
              onChange={(e) => onIncludedInSaq(r.id, e.target.checked)} />
            Included in the SAQ
          </label>
        )}
        {canUpload && !locked && !covered && (
          <>
            <button className="btn-ghost !py-1 !px-3 text-xs" disabled={busy !== null}
              onClick={() => input.current?.click()}>
              {d ? <RotateCcw size={13} /> : <Upload size={13} />}
              {busy === `req-${r.id}` ? "Uploading…" : d ? "Replace" : "Upload"}
            </button>
            <input ref={input} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(r.id, f);
                e.target.value = "";
              }} />
          </>
        )}
      </div>
      {covered && !d ? (
        <p className="text-xs text-muted pl-7">
          Included in the SAQ{saqUploaded ? "." : " — upload the SAQ above."}
        </p>
      ) : d ? (
        <div className="flex flex-wrap items-center gap-2 text-xs pl-7">
          <FileText size={13} className="text-muted" />
          <button className="text-accent hover:underline" onClick={() => onOpen(d.id)}>
            {d.original_name ?? r.label}
          </button>
          <span className="text-muted">
            {formatSize(d.size_bytes)}
            {d.version > 1 && ` · v${d.version}`} · {formatDateTime(d.uploaded_at)}
          </span>
          {review && <span className={cn("ml-auto", review.cls)}>{review.label}</span>}
        </div>
      ) : (
        <p className="text-xs text-muted pl-7">Not uploaded yet.</p>
      )}
      {d?.review_note && d.review_status === "replace_requested" && (
        <p className="text-xs text-warning pl-7 whitespace-pre-line">USECTA: {d.review_note}</p>
      )}
    </div>
  );
}
