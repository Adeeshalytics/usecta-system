"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Download, FileSpreadsheet, X } from "lucide-react";
import { api } from "@/lib/api";
import type { ImportPreview } from "@/lib/types";
import { cn } from "@/lib/utils";

const FIELD_LABEL: Record<string, string> = {
  item_number: "Item number",
  item: "Item",
  quantity: "Quantity",
  unit: "Unit",
  specification: "Specification",
  bid_bond: "Bid bond",
  tender_sample: "Tender sample",
};
const FIELDS = ["item_number", "item", "quantity", "specification", "bid_bond", "tender_sample"];

/** Upload a tender's item list (CSV / Excel), check the preview, then import. */
export default function ItemImportDialog({
  tenderId,
  onClose,
  onImported,
}: {
  tenderId: string;
  onClose: () => void;
  onImported: (preview: ImportPreview) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(f: File) {
    setFile(f);
    setPreview(null);
    setError(null);
    setBusy("preview");
    try {
      setPreview(await api.previewItemList(tenderId, f));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file");
    } finally {
      setBusy(null);
    }
  }

  async function doImport() {
    if (!file) return;
    setBusy("import");
    setError(null);
    try {
      onImported(await api.importItemList(tenderId, file));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
      setBusy(null);
    }
  }

  const lkr = (v: number | null) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="card w-full max-w-5xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div>
            <div className="text-sm font-medium text-primary">Upload item list</div>
            <div className="text-[11px] text-muted">
              CSV or Excel. Columns: Item Number, Item, Quantity · optional: Specification, Bid Bond, Tender Sample
            </div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-ghost" onClick={() => input.current?.click()} disabled={busy !== null}>
              <FileSpreadsheet size={16} /> {file ? "Choose another file" : "Choose file"}
            </button>
            <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) choose(f);
                e.target.value = "";
              }} />
            {file && <span className="text-sm text-primary">{file.name}</span>}
            <a href="/templates/tender-items-template.csv" download
              className="ml-auto inline-flex items-center gap-1 text-xs text-accent hover:underline">
              <Download size={13} /> Template (CSV)
            </a>
          </div>

          {busy === "preview" && <p className="text-sm text-muted">Reading the file…</p>}
          {error && <p className="text-sm text-danger">{error}</p>}

          {preview && (
            <>
              <div className="flex flex-wrap gap-2 text-xs">
                {FIELDS.filter((f) => f !== "bid_bond" || preview.uses_bid_bonds).map((f) => {
                  const found = preview.columns[f];
                  return (
                    <span key={f} title={found ? `Column "${found}"` : "Not in the file"}
                      className={cn("px-2 py-1 rounded border",
                        found ? "border-success/40 bg-success/10 text-success" : "border-border text-muted")}>
                      {found ? "✓" : "–"} {FIELD_LABEL[f]}
                    </span>
                  );
                })}
                {preview.ignored_columns.length > 0 && (
                  <span className="px-2 py-1 text-muted">Ignored: {preview.ignored_columns.join(", ")}</span>
                )}
              </div>

              <p className="text-sm text-primary">
                <b>{preview.rows.length}</b> items: {preview.adds} new
                {preview.updates > 0 && <>, <span className="text-warning">{preview.updates} will update existing items</span></>}
                {preview.uses_bid_bonds && <> · bid bonds for {preview.with_bid_bond}</>}
                {" · "}tender samples for {preview.with_sample}
                {preview.warnings > 0 && (
                  <span className="text-warning"> · {preview.warnings} to check</span>
                )}
              </p>
              {preview.updates > 0 && (
                <p className="text-xs text-muted">
                  Items with the same number are updated from the file; empty cells keep what is already there.
                </p>
              )}

              <div className="border border-border rounded-md overflow-x-auto">
                <table className="w-full text-sm min-w-[820px]">
                  <thead>
                    <tr className="text-left text-muted text-xs uppercase tracking-wide">
                      <th className="px-3 py-2 font-medium w-10">#</th>
                      <th className="px-3 py-2 font-medium">Item</th>
                      <th className="px-3 py-2 font-medium">Qty</th>
                      {preview.uses_bid_bonds && <th className="px-3 py-2 font-medium text-right">Bid bond (LKR)</th>}
                      <th className="px-3 py-2 font-medium">Sample</th>
                      <th className="px-3 py-2 font-medium">Specification</th>
                      <th className="px-3 py-2 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.row} className={cn("border-t border-border align-top", r.warnings.length > 0 && "bg-warning/5")}>
                        <td className="px-3 py-2 mono text-muted">{r.item_number}</td>
                        <td className="px-3 py-2">
                          <div className="text-primary">{r.item}</div>
                          <div className="text-[11px] text-muted">
                            {r.matched_item ? `Price history: ${r.matched_item}` : "New to the Item Master"}
                          </div>
                          {r.warnings.map((w) => (
                            <div key={w} className="text-[11px] text-warning flex items-center gap-1">
                              <AlertTriangle size={11} /> {w}
                            </div>
                          ))}
                        </td>
                        <td className="px-3 py-2 mono text-muted whitespace-nowrap">
                          {r.quantity != null ? `${r.quantity.toLocaleString("en-US")} ${r.unit ?? ""}` : "—"}
                        </td>
                        {preview.uses_bid_bonds && (
                          <td className="px-3 py-2 mono text-right text-primary">{lkr(r.bid_bond)}</td>
                        )}
                        <td className="px-3 py-2 text-muted">{r.tender_sample ?? "—"}</td>
                        <td className="px-3 py-2 text-xs text-muted max-w-[280px] cell-wrap">
                          <div className="line-clamp-2 whitespace-pre-line">{r.specification ?? "—"}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span className={cn("text-[11px] px-1.5 py-0.5 rounded",
                            r.action === "add" ? "bg-success/15 text-success" : "bg-warning/15 text-warning")}>
                            {r.action === "add" ? "New" : "Update"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="flex gap-3 px-5 py-3 border-t border-border">
          <button className="btn-primary" onClick={doImport} disabled={!preview || busy !== null}>
            {busy === "import" ? "Importing…" : preview ? `Import ${preview.rows.length} items` : "Import"}
          </button>
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
