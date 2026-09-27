"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { Item } from "@/lib/types";
import EmptyState from "@/components/shared/EmptyState";

export default function ItemsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [standard, setStandard] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api
        .listItems({
          q: q || undefined,
          category: category || undefined,
          standard: standard || undefined,
        })
        .then(setItems)
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, category, standard]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[10rem]">
          <h1 className="text-lg font-semibold text-primary">Item Master</h1>
          <p className="text-sm text-muted">
            Canonical item registry with aliases for cross-tender matching.
          </p>
        </div>
        <Link href="/items/new" className="btn-primary">
          <Plus size={16} /> Add Item
        </Link>
      </div>

      <div className="flex gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            className="input pl-9"
            placeholder="Search item name…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <input
          className="input max-w-[160px]"
          placeholder="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />
        <input
          className="input max-w-[120px]"
          placeholder="Standard"
          value={standard}
          onChange={(e) => setStandard(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : items.length === 0 ? (
        <EmptyState
          title="No items yet"
          description="Add pharmaceutical items to build your canonical registry. Aliases keep price history connected across tenders."
          ctaLabel="Add Item"
          ctaHref="/items/new"
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2.5 font-medium">Item</th>
                <th className="px-5 py-2.5 font-medium">Standard</th>
                <th className="px-5 py-2.5 font-medium">Category</th>
                <th className="px-5 py-2.5 font-medium">Unit</th>
                <th className="px-5 py-2.5 font-medium">CAS</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="border-t border-border hover:bg-border/20">
                  <td className="px-5 py-3 cell-wrap">
                    <Link
                      href={`/items/${it.id}`}
                      className="text-accent hover:underline"
                    >
                      {it.canonical_name}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-muted">{it.standard ?? "—"}</td>
                  <td className="px-5 py-3 text-muted">{it.category ?? "—"}</td>
                  <td className="px-5 py-3 text-muted">
                    {it.unit_of_measure ?? "—"}
                  </td>
                  <td className="px-5 py-3 text-muted mono">
                    {it.cas_number ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
