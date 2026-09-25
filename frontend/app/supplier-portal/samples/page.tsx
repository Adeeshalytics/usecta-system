"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Circle } from "lucide-react";
import { DOC_LABEL, STAGE2_DOC_TYPES, portalAdmin, type ReferenceDoc } from "@/lib/portal";
import { ReferenceList, ReferenceUpload } from "@/components/portal/ReferenceFiles";

// Samples suppliers usually need: letters and forms they fill in themselves.
const KEY_TYPES = ["MAL", "POA", "SAQ"];
const TYPES = STAGE2_DOC_TYPES.filter((t) => t !== "OTHER");

export default function SampleDocuments() {
  const [rows, setRows] = useState<ReferenceDoc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [docType, setDocType] = useState<string>("MAL");
  const [title, setTitle] = useState(`Sample ${DOC_LABEL.MAL}`);

  useEffect(() => {
    portalAdmin.samples().then(setRows).catch((e) => setError(e.message));
  }, []);

  function chooseType(t: string) {
    // Keep a title the user typed; replace one we suggested.
    const suggested = (x: string) => (x ? `Sample ${DOC_LABEL[x]}` : "");
    if (!title.trim() || title === suggested(docType)) setTitle(suggested(t));
    setDocType(t);
  }

  const have = new Set((rows ?? []).map((r) => r.doc_type));

  return (
    <div className="space-y-5 max-w-4xl">
      <Link href="/supplier-portal" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> Supplier Portal
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-primary">Sample documents</h1>
        <p className="text-sm text-muted">
          Sample letters and blank forms for suppliers. They are shared by every tender and appear once a
          supplier&apos;s offer is accepted: next to the matching document, and in a &ldquo;Download all
          samples&rdquo; zip. Upload Word (.docx) when suppliers should fill the file in.
        </p>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        {KEY_TYPES.map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            {have.has(t) ? <CheckCircle2 size={15} className="text-success" /> : <Circle size={15} className="text-muted" />}
            <span className={have.has(t) ? "text-primary" : "text-muted"}>{DOC_LABEL[t]}</span>
          </span>
        ))}
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="text-sm font-medium text-primary">Add a sample</h2>
        <ReferenceUpload
          title={title}
          onTitleChange={setTitle}
          titlePlaceholder="e.g. Sample Manufacturer Authorization Letter"
          onUpload={async (t, file) => {
            setRows(await portalAdmin.uploadSample(t, docType, file));
            setTitle(docType ? `Sample ${DOC_LABEL[docType]}` : "");
          }}
        >
          <div>
            <label className="label">Sample of</label>
            <select className="input" value={docType} onChange={(e) => chooseType(e.target.value)}>
              {TYPES.map((t) => (
                <option key={t} value={t}>{DOC_LABEL[t]}</option>
              ))}
              <option value="">General (with every accepted offer)</option>
            </select>
          </div>
        </ReferenceUpload>
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="text-sm font-medium text-primary">Library{rows ? ` (${rows.length})` : ""}</h2>
        {error && <p className="text-sm text-danger">{error}</p>}
        {!rows ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : (
          <ReferenceList
            files={rows}
            showType
            empty="No samples yet."
            onOpen={(r) => portalAdmin.openReference(r).catch((e) => setError(e.message))}
            onDelete={async (r) => {
              try {
                await portalAdmin.deleteReference(r.id);
                setRows((rs) => rs?.filter((x) => x.id !== r.id) ?? null);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Could not delete");
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
