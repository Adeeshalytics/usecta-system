"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { FuzzyMatch } from "@/lib/types";

const STANDARDS = ["", "BP", "USP", "IP", "EP"];
const CATEGORIES = ["", "API", "Excipient", "Packaging", "Finished Product"];

export default function NewItemPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    canonical_name: "",
    standard: "",
    category: "",
    unit_of_measure: "",
    cas_number: "",
    description: "",
  });
  const [suggestions, setSuggestions] = useState<FuzzyMatch[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // "did you mean X?" fuzzy suggestions as you type the name
  useEffect(() => {
    const name = form.canonical_name.trim();
    if (name.length < 3) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      const qs = new URLSearchParams({ name });
      fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/items/suggest?${qs}`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("spmc_access_token") ?? ""}`,
          },
        }
      )
        .then((r) => (r.ok ? r.json() : []))
        .then(setSuggestions)
        .catch(() => setSuggestions([]));
    }, 300);
    return () => clearTimeout(t);
  }, [form.canonical_name]);

  function update(key: string, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const created = await api.createItem({
        canonical_name: form.canonical_name,
        standard: form.standard || null,
        category: form.category || null,
        unit_of_measure: form.unit_of_measure || null,
        cas_number: form.cas_number || null,
        description: form.description || null,
      });
      router.push(`/items/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create item");
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link
        href="/items"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to items
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-primary">Add Item</h1>
        <p className="text-sm text-muted">
          Create a canonical item. Aliases can be added on the detail page.
        </p>
      </div>

      <form onSubmit={submit} className="card p-6 space-y-4">
        <div>
          <label className="label">Canonical name *</label>
          <input
            className="input"
            placeholder="Amoxicillin Trihydrate"
            value={form.canonical_name}
            onChange={(e) => update("canonical_name", e.target.value)}
            required
          />
          {suggestions.length > 0 && (
            <div className="mt-2 rounded-md border border-warning/40 bg-warning/10 p-3">
              <div className="text-xs text-warning font-medium mb-1">
                Did you mean an existing item?
              </div>
              <ul className="space-y-1">
                {suggestions.map((s) => (
                  <li key={s.item_id} className="text-sm">
                    <Link
                      href={`/items/${s.item_id}`}
                      className="text-accent hover:underline"
                    >
                      {s.canonical_name}
                    </Link>{" "}
                    <span className="text-muted mono text-xs">
                      ({Math.round(s.confidence)}% · {s.matched_on})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Standard</label>
            <select
              className="input"
              value={form.standard}
              onChange={(e) => update("standard", e.target.value)}
            >
              {STANDARDS.map((s) => (
                <option key={s} value={s}>
                  {s || "—"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Category</label>
            <select
              className="input"
              value={form.category}
              onChange={(e) => update("category", e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c || "—"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Unit of measure</label>
            <input
              className="input"
              placeholder="kg"
              value={form.unit_of_measure}
              onChange={(e) => update("unit_of_measure", e.target.value)}
            />
          </div>
          <div>
            <label className="label">CAS number</label>
            <input
              className="input mono"
              value={form.cas_number}
              onChange={(e) => update("cas_number", e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="label">Description</label>
          <textarea
            className="input min-h-[80px]"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
          />
        </div>

        {error && <div className="text-sm text-danger">{error}</div>}
        <div className="flex gap-3 pt-2">
          <button className="btn-primary" disabled={saving}>
            {saving ? "Creating…" : "Create Item"}
          </button>
          <Link href="/items" className="btn-ghost">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
