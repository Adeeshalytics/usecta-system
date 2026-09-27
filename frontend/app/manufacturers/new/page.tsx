"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";

export default function NewManufacturerPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: "",
    country: "",
    gmp_status: "unknown",
    gmp_expiry: "",
    ndqal_registered: false,
    ndqal_expiry: "",
    website: "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function up(k: string, v: string | boolean) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.createManufacturer({
        name: form.name,
        country: form.country || null,
        gmp_status: form.gmp_status,
        gmp_expiry: form.gmp_expiry || null,
        ndqal_registered: form.ndqal_registered,
        ndqal_expiry: form.ndqal_expiry || null,
        website: form.website || null,
        notes: form.notes || null,
      });
      router.push("/companies?type=manufacturer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link
        href="/companies?type=manufacturer"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to manufacturers
      </Link>
      <h1 className="text-lg font-semibold text-primary">Add Manufacturer</h1>

      <form onSubmit={submit} className="card p-6 space-y-4">
        <div>
          <label className="label">Name *</label>
          <input
            className="input"
            value={form.name}
            onChange={(e) => up("name", e.target.value)}
            required
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Country</label>
            <input
              className="input"
              value={form.country}
              onChange={(e) => up("country", e.target.value)}
            />
          </div>
          <div>
            <label className="label">GMP status</label>
            <select
              className="input"
              value={form.gmp_status}
              onChange={(e) => up("gmp_status", e.target.value)}
            >
              <option value="unknown">Unknown</option>
              <option value="valid">Valid</option>
              <option value="expired">Expired</option>
            </select>
          </div>
          <div>
            <label className="label">GMP expiry</label>
            <input
              className="input"
              type="date"
              value={form.gmp_expiry}
              onChange={(e) => up("gmp_expiry", e.target.value)}
            />
          </div>
          <div>
            <label className="label">NDQAL expiry</label>
            <input
              className="input"
              type="date"
              value={form.ndqal_expiry}
              onChange={(e) => up("ndqal_expiry", e.target.value)}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-primary">
          <input
            type="checkbox"
            checked={form.ndqal_registered}
            onChange={(e) => up("ndqal_registered", e.target.checked)}
          />
          NDQAL registered
        </label>
        <div>
          <label className="label">Website</label>
          <input
            className="input"
            value={form.website}
            onChange={(e) => up("website", e.target.value)}
          />
        </div>
        <div>
          <label className="label">Notes</label>
          <textarea
            className="input min-h-[80px]"
            value={form.notes}
            onChange={(e) => up("notes", e.target.value)}
          />
        </div>
        {error && <div className="text-sm text-danger">{error}</div>}
        <div className="flex gap-3 pt-2">
          <button className="btn-primary" disabled={saving}>
            {saving ? "Creating…" : "Create"}
          </button>
          <Link href="/companies?type=manufacturer" className="btn-ghost">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
