"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, X } from "lucide-react";
import { api } from "@/lib/api";
import type { ItemDetail, PriceHistoryRow } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { useCurrency } from "@/lib/currency";
import QuotedPrice from "@/components/shared/QuotedPrice";
import { PriceTrendPlot, useChartsSoon } from "@/components/charts/Charts";

export default function ItemDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const { hist } = useCurrency();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newAlias, setNewAlias] = useState("");
  useChartsSoon();

  function load() {
    api
      .getItem(id)
      .then(setItem)
      .finally(() => setLoading(false));
    api.priceHistory(id).then(setHistory).catch(() => setHistory([]));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function addAlias() {
    if (!newAlias.trim()) return;
    await api.addAlias(id, newAlias.trim());
    setNewAlias("");
    load();
  }

  async function removeAlias(aliasId: string) {
    await api.deleteAlias(id, aliasId);
    load();
  }

  if (loading) return <div className="text-sm text-muted">Loading…</div>;
  if (!item) return <div className="text-sm text-danger">Item not found.</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      <Link
        href="/items"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to items
      </Link>

      <div>
        <h1 className="text-xl font-semibold text-primary">
          {item.canonical_name}
        </h1>
        <div className="flex gap-2 mt-2 text-xs">
          {item.standard && (
            <span className="px-2 py-0.5 rounded bg-border/50 text-muted">
              {item.standard}
            </span>
          )}
          {item.category && (
            <span className="px-2 py-0.5 rounded bg-border/50 text-muted">
              {item.category}
            </span>
          )}
          {item.unit_of_measure && (
            <span className="px-2 py-0.5 rounded bg-border/50 text-muted">
              per {item.unit_of_measure}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="label">CAS number</div>
          <div className="text-primary mono">{item.cas_number ?? "—"}</div>
        </div>
        <div className="card p-5">
          <div className="label">Created</div>
          <div className="text-primary">{formatDate(item.created_at)}</div>
        </div>
        <div className="card p-5">
          <div className="label">Description</div>
          <div className="text-primary text-sm">{item.description ?? "—"}</div>
        </div>
      </div>

      <div className="card p-6">
        <h2 className="text-sm font-medium text-primary mb-4">
          Price trend across tenders
        </h2>
        <PriceTrendPlot rows={history} />
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            All records ({history.length})
          </h2>
        </div>
        {history.length === 0 ? (
          <div className="p-5 text-sm text-muted">
            No historical prices yet. Upload past-tender sheets from a tender&apos;s
            upload page.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted text-xs uppercase tracking-wide">
                  <th className="px-5 py-2 font-medium">Tender</th>
                  <th className="px-5 py-2 font-medium">Price</th>
                  <th className="px-5 py-2 font-medium">As quoted</th>
                  <th className="px-5 py-2 font-medium">Local Agent</th>
                  <th className="px-5 py-2 font-medium">Supplier</th>
                  <th className="px-5 py-2 font-medium">Manufacturer</th>
                </tr>
              </thead>
              <tbody>
                {history.map((r, i) => {
                  const isLowest = i === 0; // sorted ascending by USD from API
                  return (
                    <tr
                      key={r.id}
                      className={`border-t border-border ${
                        isLowest ? "bg-success/5" : ""
                      }`}
                    >
                      <td className="px-5 py-3 mono text-accent">
                        {r.tender_reference ?? "—"}
                      </td>
                      <td className="px-5 py-3 mono text-primary">
                        {hist(r.unit_price_usd, r.unit_price_lkr)}
                        {isLowest && (
                          <span className="ml-2 text-[10px] text-success">
                            ← lowest
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 mono text-muted">
                        <QuotedPrice
                          price={r.unit_price}
                          ttPrice={r.tt_unit_price}
                          currency={r.currency}
                        />
                      </td>
                      <td className="px-5 py-3 text-primary">
                        {r.local_agent ?? "—"}
                      </td>
                      <td className="px-5 py-3 text-muted">{r.trader ?? "—"}</td>
                      <td className="px-5 py-3 text-muted">
                        {r.manufacturer ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Aliases ({item.aliases.length})
          </h2>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex gap-2">
            <input
              className="input"
              placeholder="Add alias, e.g. Amoxicillin (Trihydrate) BP"
              value={newAlias}
              onChange={(e) => setNewAlias(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addAlias()}
            />
            <button className="btn-primary" onClick={addAlias}>
              <Plus size={16} /> Add
            </button>
          </div>
          {item.aliases.length === 0 ? (
            <p className="text-sm text-muted">
              No aliases yet. Aliases map name variations to this canonical item.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {item.aliases.map((a) => (
                <span
                  key={a.id}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-border/50 text-sm text-primary"
                >
                  {a.alias}
                  <button
                    onClick={() => removeAlias(a.id)}
                    className="text-muted hover:text-danger"
                  >
                    <X size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
