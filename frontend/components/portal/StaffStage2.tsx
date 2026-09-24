"use client";

import { useState } from "react";
import { Check, FileText, RotateCcw, Upload } from "lucide-react";
import type { RequirementStatus } from "@/lib/portal";
import { cn } from "@/lib/utils";
import { formatDateTime, formatSize } from "./format";

const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "To review", cls: "bg-accent/15 text-accent" },
  approved: { label: "Approved", cls: "bg-success/15 text-success" },
  replace_requested: { label: "Replacement requested", cls: "bg-warning/15 text-warning" },
};

type Asking = { kind: "replace"; docId: string } | { kind: "separate"; requirementId: string };

/** Staff view of the stage-2 checklist: approve / request replacement per file;
 *  for documents the supplier says are inside the SAQ, ask for them separately. */
export default function StaffStage2({
  requirements,
  canReview,
  onOpen,
  onReview,
  onAskSeparately,
}: {
  requirements: RequirementStatus[];
  canReview: boolean;
  onOpen: (docId: string) => void;
  onReview: (docId: string, action: "approve" | "replace", note?: string) => Promise<void>;
  onAskSeparately: (requirementId: string, note: string) => Promise<void>;
}) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setAsking(null);
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  if (requirements.length === 0) {
    return <p className="text-sm text-muted">No supporting documents are required for this offer.</p>;
  }

  const isAsking = (r: RequirementStatus) =>
    asking &&
    ((asking.kind === "replace" && asking.docId === r.document?.id) ||
      (asking.kind === "separate" && asking.requirementId === r.id));

  return (
    <div className="space-y-2">
      {requirements.map((r) => {
        const d = r.document;
        const st = d ? STATUS[d.review_status] : null;
        return (
          <div key={r.id} className={cn("border border-border rounded-md p-3 space-y-2", r.saq_part && "ml-4")}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-primary flex-1">
                {r.label}
                {!r.required && <span className="text-xs text-muted"> (optional)</span>}
              </span>
              {st ? (
                <span className={cn("px-2 py-0.5 rounded text-[11px]", st.cls)}>{st.label}</span>
              ) : r.included_in_saq ? (
                <span className="px-2 py-0.5 rounded text-[11px] bg-border/60 text-primary">Included in the SAQ</span>
              ) : (
                <span className="text-[11px] text-muted">Not uploaded</span>
              )}
            </div>
            {d && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <FileText size={13} className="text-muted" />
                <button className="text-accent hover:underline" onClick={() => onOpen(d.id)}>
                  {d.original_name ?? r.label}
                </button>
                <span className="text-muted">
                  {formatSize(d.size_bytes)}
                  {d.version > 1 && ` · v${d.version}`} · {formatDateTime(d.uploaded_at)}
                </span>
                {canReview && d.review_status === "pending" && (
                  <span className="ml-auto flex gap-2">
                    <button className="btn-ghost !py-0.5 !px-2 text-xs text-success" disabled={busy}
                      onClick={() => run(() => onReview(d.id, "approve"))}>
                      <Check size={13} /> Approve
                    </button>
                    <button className="btn-ghost !py-0.5 !px-2 text-xs text-warning" disabled={busy}
                      onClick={() => { setAsking({ kind: "replace", docId: d.id }); setNote(""); }}>
                      <RotateCcw size={13} /> Request replacement
                    </button>
                  </span>
                )}
              </div>
            )}
            {!d && r.included_in_saq && canReview && (
              <div className="flex justify-end">
                <button className="btn-ghost !py-0.5 !px-2 text-xs text-warning" disabled={busy}
                  onClick={() => { setAsking({ kind: "separate", requirementId: r.id }); setNote(""); }}>
                  <Upload size={13} /> Not in the SAQ? Ask to upload separately
                </button>
              </div>
            )}
            {d?.review_note && <p className="text-xs text-muted whitespace-pre-line">Note: {d.review_note}</p>}
            {isAsking(r) && (
              <div className="space-y-2">
                <textarea className="input text-xs" rows={2} value={note} onChange={(e) => setNote(e.target.value)}
                  placeholder="Message to the supplier (required)" />
                <div className="flex gap-2">
                  <button className="btn-primary !py-1 text-xs" disabled={!note.trim() || busy}
                    onClick={() => run(() =>
                      asking!.kind === "replace"
                        ? onReview(asking!.docId, "replace", note.trim())
                        : onAskSeparately(r.id, note.trim()))}>
                    Send request
                  </button>
                  <button className="btn-ghost !py-1 text-xs" onClick={() => setAsking(null)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
