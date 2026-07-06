"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";

export default function NewTenderPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    reference: "",
    authority: "SPMC",
    title: "",
    closing_date: "",
    pre_bid_date: "",
    submission_address: "",
    notes: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        reference: form.reference,
        authority: form.authority,
        title: form.title || null,
        submission_address: form.submission_address || null,
        notes: form.notes || null,
      };
      if (form.closing_date)
        payload.closing_date = new Date(form.closing_date).toISOString();
      if (form.pre_bid_date)
        payload.pre_bid_date = new Date(form.pre_bid_date).toISOString();
      const created = await api.createTender(payload);
      router.push(`/tenders/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create tender");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link
        href="/tenders"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to tenders
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-primary">New Tender</h1>
        <p className="text-sm text-muted">Create a tender workspace.</p>
      </div>

      <form onSubmit={submit} className="card p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Reference *</label>
            <input
              className="input mono"
              placeholder="SPMC/02/2026"
              value={form.reference}
              onChange={(e) => update("reference", e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label">Authority</label>
            <input
              className="input"
              value={form.authority}
              onChange={(e) => update("authority", e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Title</label>
          <input
            className="input"
            placeholder="Supply of Active Pharmaceutical Ingredients"
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Closing date</label>
            <input
              className="input"
              type="datetime-local"
              value={form.closing_date}
              onChange={(e) => update("closing_date", e.target.value)}
            />
          </div>
          <div>
            <label className="label">Pre-bid meeting</label>
            <input
              className="input"
              type="datetime-local"
              value={form.pre_bid_date}
              onChange={(e) => update("pre_bid_date", e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="label">Submission address</label>
          <input
            className="input"
            value={form.submission_address}
            onChange={(e) => update("submission_address", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Notes</label>
          <textarea
            className="input min-h-[80px]"
            value={form.notes}
            onChange={(e) => update("notes", e.target.value)}
          />
        </div>
        {error && <div className="text-sm text-danger">{error}</div>}
        <div className="flex gap-3 pt-2">
          <button className="btn-primary" disabled={saving}>
            {saving ? "Creating…" : "Create Tender"}
          </button>
          <Link href="/tenders" className="btn-ghost">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
