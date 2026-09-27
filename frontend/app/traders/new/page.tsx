"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";

export default function NewTraderPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    company_name: "",
    contact_person: "",
    email: "",
    phone: "",
    whatsapp: "",
    country: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update(k: string, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.createTrader({
        company_name: form.company_name,
        contact_person: form.contact_person || null,
        email: form.email || null,
        phone: form.phone || null,
        whatsapp: form.whatsapp || null,
        country: form.country || null,
        notes: form.notes || null,
      });
      router.push("/companies?type=trader");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create trader");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link
        href="/companies?type=trader"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to traders
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-primary">Add Trader</h1>
        <p className="text-sm text-muted">Create a supplier record.</p>
      </div>

      <form onSubmit={submit} className="card p-6 space-y-4">
        <div>
          <label className="label">Company name *</label>
          <input
            className="input"
            value={form.company_name}
            onChange={(e) => update("company_name", e.target.value)}
            required
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Contact person</label>
            <input
              className="input"
              value={form.contact_person}
              onChange={(e) => update("contact_person", e.target.value)}
            />
          </div>
          <div>
            <label className="label">Country</label>
            <input
              className="input"
              value={form.country}
              onChange={(e) => update("country", e.target.value)}
            />
          </div>
          <div>
            <label className="label">Email</label>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
            />
          </div>
          <div>
            <label className="label">Phone</label>
            <input
              className="input mono"
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
            />
          </div>
          <div>
            <label className="label">WhatsApp</label>
            <input
              className="input mono"
              value={form.whatsapp}
              onChange={(e) => update("whatsapp", e.target.value)}
            />
          </div>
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
            {saving ? "Creating…" : "Create Trader"}
          </button>
          <Link href="/companies?type=trader" className="btn-ghost">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
