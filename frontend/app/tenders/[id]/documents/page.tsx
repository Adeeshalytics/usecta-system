"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, X } from "lucide-react";
import { api } from "@/lib/api";
import type { DocumentGrid, ItemDocument } from "@/lib/types";
import DocumentStatusBadge from "@/components/documents/DocumentStatusBadge";
import EmptyState from "@/components/shared/EmptyState";

const STATUSES = ["not_requested", "requested", "received", "verified", "expired"];

export default function DocumentTrackerPage() {
  const { id } = useParams() as { id: string };
  const [grid, setGrid] = useState<DocumentGrid | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [editing, setEditing] = useState<{
    tenderItemId: string;
    itemName: string;
    docType: string;
    doc?: ItemDocument;
  } | null>(null);

  const load = useCallback(() => {
    api
      .documentGrid(id)
      .then(setGrid)
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(load, [load]);

  // Lookup: `${itemId}|${docType}` -> document
  const docMap = useMemo(() => {
    const m = new Map<string, ItemDocument>();
    grid?.documents.forEach((d) =>
      m.set(`${d.tender_item_id}|${d.document_type}`, d)
    );
    return m;
  }, [grid]);

  if (loading) return <div className="text-sm text-muted">Loading…</div>;

  const items = grid?.items ?? [];
  const types = grid?.document_types ?? [];
  const progress = grid?.progress ?? { complete: 0, total: 0 };
  const pct =
    progress.total > 0 ? Math.round((progress.complete / progress.total) * 100) : 0;

  const visibleItems = onlyMissing
    ? items.filter((it) =>
        types.some((t) => {
          const d = docMap.get(`${it.tender_item_id}|${t}`);
          return !d || !["received", "verified"].includes(d.status);
        })
      )
    : items;

  return (
    <div className="space-y-5">
      <Link
        href={`/tenders/${id}`}
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to tender
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[10rem]">
          <h1 className="text-lg font-semibold text-primary">
            Document & Compliance Tracker
          </h1>
          <p className="text-sm text-muted">
            Per item per required document. Click a cell to update.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={onlyMissing}
            onChange={(e) => setOnlyMissing(e.target.checked)}
          />
          Only missing
        </label>
      </div>

      <div className="card p-4">
        <div className="flex items-center justify-between text-xs text-muted mb-2">
          <span>Completion</span>
          <span className="mono">
            {progress.complete} / {progress.total} ({pct}%)
          </span>
        </div>
        <div className="h-2 rounded-full bg-border overflow-hidden">
          <div
            className="h-full bg-success rounded-full"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="No items in this tender"
          description="Add items in the workspace first — documents are tracked per item."
          ctaLabel="Open Workspace"
          ctaHref={`/tenders/${id}/workspace`}
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm min-w-[700px]">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-4 py-2.5 font-medium sticky left-0 bg-surface">
                  Item
                </th>
                {types.map((t) => (
                  <th key={t} className="px-2 py-2.5 font-medium text-center w-20">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((it) => (
                <tr key={it.tender_item_id} className="border-t border-border">
                  <td className="px-4 py-2 text-primary sticky left-0 bg-surface cell-wrap max-md:min-w-[10rem]">
                    <span className="text-muted mono mr-2">
                      {it.item_number ?? ""}
                    </span>
                    {it.item_name}
                  </td>
                  {types.map((t) => {
                    const d = docMap.get(`${it.tender_item_id}|${t}`);
                    return (
                      <td key={t} className="px-2 py-2">
                        <DocumentStatusBadge
                          status={d?.status ?? "not_requested"}
                          hasFile={!!d?.file_path}
                          onClick={() =>
                            setEditing({
                              tenderItemId: it.tender_item_id,
                              itemName: it.item_name,
                              docType: t,
                              doc: d,
                            })
                          }
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <CellEditor
          tenderId={id}
          editing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function CellEditor({
  tenderId,
  editing,
  onClose,
  onSaved,
}: {
  tenderId: string;
  editing: {
    tenderItemId: string;
    itemName: string;
    docType: string;
    doc?: ItemDocument;
  };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState(editing.doc?.status ?? "requested");
  const [expiry, setExpiry] = useState(editing.doc?.expiry_date ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await api.upsertDocument({
        tender_item_id: editing.tenderItemId,
        document_type: editing.docType,
        status,
        expiry_date: expiry || null,
      });
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      // Ensure the doc row exists, then upload.
      const doc =
        editing.doc ??
        (await api.upsertDocument({
          tender_item_id: editing.tenderItemId,
          document_type: editing.docType,
          status,
        }));
      await api.uploadDocFile(doc.id, file);
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="card w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div>
            <div className="text-sm font-medium text-primary">
              {editing.docType}
            </div>
            <div className="text-[11px] text-muted">{editing.itemName}</div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="label">Status</label>
            <select
              className="input"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Expiry date</label>
            <input
              className="input"
              type="date"
              value={expiry ?? ""}
              onChange={(e) => setExpiry(e.target.value)}
            />
          </div>
          <div>
            <label className="label">File</label>
            {editing.doc?.file_path ? (
              <button
                type="button"
                onClick={() => api.openDocumentFile(editing.doc!.id)}
                className="text-accent text-sm hover:underline block mb-2"
              >
                View current file →
              </button>
            ) : null}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={onFile}
              className="text-sm"
            />
          </div>
        </div>
        <div className="flex gap-3 px-5 py-3 border-t border-border">
          <button className="btn-primary" onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
