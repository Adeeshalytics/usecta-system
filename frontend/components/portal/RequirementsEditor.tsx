"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { DOC_LABEL, STAGE2_DOC_TYPES, portalAdmin, type AdminTenderPortal, type Requirement } from "@/lib/portal";

type Row = {
  id?: string;
  doc_type: string;
  label: string;
  required: boolean;
  saq_part: boolean;
  trader_only: boolean;
};

const toRows = (reqs: Requirement[]): Row[] =>
  reqs.map(({ id, doc_type, label, required, saq_part, trader_only }) => ({
    id, doc_type, label, required, saq_part, trader_only,
  }));

/** Staff editor for the documents suppliers must provide after acceptance. */
export default function RequirementsEditor({
  tender,
  onSaved,
}: {
  tender: AdminTenderPortal;
  onSaved: (t: AdminTenderPortal) => void;
}) {
  const [rows, setRows] = useState<Row[]>(toRows(tender.requirements));
  const spmc = tender.tender_type !== "private";
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setRows(toRows(tender.requirements)), [tender.requirements]);

  const dirty = JSON.stringify(rows) !== JSON.stringify(toRows(tender.requirements));
  const missingStandard = STAGE2_DOC_TYPES.filter((t) => t !== "OTHER" && !rows.some((r) => r.doc_type === t));

  function update(i: number, patch: Partial<Row>) {
    setMsg(null);
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  function add(doc_type: string) {
    setMsg(null);
    setRows([...rows, {
      doc_type,
      label: doc_type === "OTHER" ? "" : DOC_LABEL[doc_type],
      required: doc_type !== "OTHER",
      saq_part: spmc && ["MFG_LICENSE", "GMP", "BUSINESS_LICENSE", "CERTIFICATIONS", "DMF", "PRODUCT_INFO"].includes(doc_type),
      trader_only: doc_type === "BUSINESS_LICENSE",
    }]);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      onSaved(await portalAdmin.setRequirements(tender.id, rows.map((r) => ({ ...r, label: r.label.trim() }))));
      setMsg({ ok: true, text: "Saved" });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="px-5 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-primary">Documents required after acceptance</h2>
        {spmc ? (
          <p className="text-[11px] text-muted">
            Suppliers upload these once you accept their offer. Documents marked{" "}
            <span className="text-primary">Part of SAQ</span> are only asked for when the Supplier Approval
            Questionnaire is needed (a new supplier + manufacturer pair); the supplier can say they are inside
            the SAQ instead of uploading them separately.
            {tender.requirements.length === 0 && !tender.published_to_portal &&
              " If you leave this empty, the standard list is added when you publish."}
          </p>
        ) : (
          <p className="text-[11px] text-muted">
            Suppliers upload these once you accept their offer. Private requirement: nothing is asked for
            unless you add it here.
          </p>
        )}
      </div>
      <div className="p-5 space-y-2">
        {rows.length === 0 && <p className="text-sm text-muted">No documents will be requested.</p>}
        {rows.map((r, i) => (
          <div key={r.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2">
            <select className="input !w-auto text-xs" value={r.doc_type}
              onChange={(e) => update(i, {
                doc_type: e.target.value,
                label: e.target.value === "OTHER" ? r.label : DOC_LABEL[e.target.value],
              })}>
              {STAGE2_DOC_TYPES.map((t) => (
                <option key={t} value={t}>{t === "OTHER" ? "Other" : t.replace("_", " ")}</option>
              ))}
            </select>
            <input className={`input flex-1 min-w-[220px] text-sm ${r.saq_part ? "ml-4" : ""}`} value={r.label}
              maxLength={300} placeholder="Document name shown to suppliers"
              onChange={(e) => update(i, { label: e.target.value })} />
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <input type="checkbox" checked={r.required} onChange={(e) => update(i, { required: e.target.checked })} />
              Required
            </label>
            {spmc && (
              <label className="flex items-center gap-1.5 text-xs text-muted" title="Only asked for with the SAQ">
                <input type="checkbox" checked={r.saq_part} disabled={r.doc_type === "SAQ"}
                  onChange={(e) => update(i, { saq_part: e.target.checked })} />
                Part of SAQ
              </label>
            )}
            <label className="flex items-center gap-1.5 text-xs text-muted" title="Not asked of manufacturers">
              <input type="checkbox" checked={r.trader_only} onChange={(e) => update(i, { trader_only: e.target.checked })} />
              Traders only
            </label>
            <button className="text-muted hover:text-danger p-1" title="Remove"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {missingStandard.map((t) => (
            <button key={t} className="btn-ghost !py-1 !px-2 text-xs" onClick={() => add(t)}>
              <Plus size={13} /> {t.replace("_", " ")}
            </button>
          ))}
          <button className="btn-ghost !py-1 !px-2 text-xs" onClick={() => add("OTHER")}>
            <Plus size={13} /> Other document
          </button>
        </div>
        <div className="flex items-center gap-3 pt-2">
          <button className="btn-primary" disabled={!dirty || busy || rows.some((r) => r.label.trim().length < 2)}
            onClick={save}>
            {busy ? "Saving…" : "Save document list"}
          </button>
          {msg && <span className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.text}</span>}
        </div>
      </div>
    </div>
  );
}
