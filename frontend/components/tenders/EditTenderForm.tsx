"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { Tender } from "@/lib/types";

const STATUSES = ["active", "closed", "awarded", "cancelled"];

// Tender dates are Sri Lanka wall-clock times stored without a timezone.
const toInput = (v: string | null) => (v ? v.slice(0, 16) : "");
const fromInput = (v: string) => (v ? `${v}:00` : null);

/** Edit a tender's own details (reference, title, SPMC dates, status…). */
export default function EditTenderForm({
  tender,
  onSaved,
  onCancel,
}: {
  tender: Tender;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    reference: tender.reference,
    title: tender.title ?? "",
    closing_date: toInput(tender.closing_date),
    pre_bid_date: toInput(tender.pre_bid_date),
    submission_address: tender.submission_address ?? "",
    status: tender.status,
    notes: tender.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.updateTender(tender.id, {
        reference: f.reference.trim(),
        title: f.title.trim() || null,
        closing_date: fromInput(f.closing_date),
        pre_bid_date: fromInput(f.pre_bid_date),
        submission_address: f.submission_address.trim() || null,
        status: f.status,
        notes: f.notes.trim() || null,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="card p-5 space-y-4">
      <h2 className="text-sm font-medium text-primary">Edit tender</h2>
      <div className="grid md:grid-cols-3 gap-4">
        <div>
          <label className="label">Reference</label>
          <input className="input mono" value={f.reference} onChange={set("reference")} required />
        </div>
        <div className="md:col-span-2">
          <label className="label">Title</label>
          <input className="input" value={f.title} onChange={set("title")} placeholder="e.g. Pharmaceutical raw materials 2026" />
        </div>
        <div>
          <label className="label">SPMC closing date &amp; time</label>
          <input className="input" type="datetime-local" value={f.closing_date} onChange={set("closing_date")} />
        </div>
        <div>
          <label className="label">Pre-bid meeting</label>
          <input className="input" type="datetime-local" value={f.pre_bid_date} onChange={set("pre_bid_date")} />
        </div>
        <div>
          <label className="label">Status</label>
          <select className="input capitalize" value={f.status} onChange={set("status")}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Submission address</label>
        <input className="input" value={f.submission_address} onChange={set("submission_address")} />
      </div>
      <div>
        <label className="label">Notes</label>
        <textarea className="input" rows={2} value={f.notes} onChange={set("notes")} />
      </div>
      {f.status !== "active" && tender.status === "active" && (
        <p className="text-xs text-warning">
          Once the tender is no longer active, suppliers can&apos;t start or submit offers for it on the portal.
        </p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
