"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { api } from "@/lib/api";

const LABELS: Record<string, string> = {
  items: "tender items",
  historical_prices: "SPMC bid prices (price history)",
  trader_quotes: "trader quotes",
  supplier_offers: "supplier offers",
  supplier_documents: "uploaded supplier documents",
  reference_files: "reference files",
  bid_bonds: "bid bond entries",
  priced_bids: "My Bids prices",
};

/** Permanently delete a tender and everything under it (admins only). */
export default function DeleteTenderDialog({
  tenderId,
  reference,
  onClose,
  onDeleted,
}: {
  tenderId: string;
  reference: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.tenderDeleteSummary(tenderId).then(setCounts).catch((e) => setError(e.message));
  }, [tenderId]);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api.deleteTender(tenderId, typed.trim());
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete");
      setBusy(false);
    }
  }

  const listed = counts ? Object.entries(counts).filter(([, n]) => n > 0) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="card w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div className="flex items-center gap-2 text-danger">
            <AlertTriangle size={18} />
            <span className="text-sm font-medium">Delete {reference} permanently</span>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-4 text-sm">
          <p className="text-primary">This can&apos;t be undone. The tender and everything under it will be removed:</p>
          {!counts ? (
            <p className="text-muted">{error ?? "Checking…"}</p>
          ) : listed.length === 0 ? (
            <p className="text-muted">Nothing else is attached to this tender.</p>
          ) : (
            <ul className="list-disc pl-5 text-muted space-y-0.5">
              {listed.map(([k, n]) => (
                <li key={k}><span className="text-primary mono">{n}</span> {LABELS[k] ?? k.replace(/_/g, " ")}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">
            Companies and Item Master entries are kept. Suppliers lose access to their offers for this tender.
          </p>
          <div>
            <label className="label">Type <span className="mono normal-case text-primary">{reference}</span> to confirm</label>
            <input className="input mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
          </div>
          {error && counts && <p className="text-danger">{error}</p>}
        </div>
        <div className="flex gap-3 px-5 py-3 border-t border-border">
          <button className="btn bg-danger text-white hover:bg-danger/90 disabled:opacity-50"
            disabled={typed.trim() !== reference || busy || !counts} onClick={remove}>
            {busy ? "Deleting…" : "Delete permanently"}
          </button>
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
