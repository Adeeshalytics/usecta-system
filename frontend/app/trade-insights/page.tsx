"use client";

import { useEffect, useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import EmptyState from "@/components/shared/EmptyState";
import ImportPanel from "@/components/trade/ImportPanel";
import ShipmentTable from "@/components/trade/ShipmentTable";
import { getTokenRole } from "@/lib/api";
import { useChartColors } from "@/lib/theme";
import { tradeApi, type Shipment } from "@/lib/trade";

const groups = [
  { field: "buyer", label: "Buyer" },
  { field: "supplier", label: "Supplier" },
  { field: "origin", label: "Country of origin" },
] as const;
type Group = typeof groups[number]["field"];
const emptyFilters = { query: "", buyer: "", supplier: "", origin: "", start: "", end: "" };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const shortDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
const groupKey = (value: string | null) => value?.toLowerCase() ?? "";

function rankProducts(shipments: Shipment[]) {
  const products = new Map<string, {
    key: string; name: string; hsCode: string | null; count: number; value: number | null;
  }>();
  for (const row of shipments) {
    const name = row.product.replace(/\s+/g, " ").replace(/[,;]+$/, "").trim() || row.product;
    const key = JSON.stringify([row.hs_code, groupKey(name)]);
    let product = products.get(key);
    if (!product) {
      product = { key, name, hsCode: row.hs_code, count: 0, value: null };
      products.set(key, product);
    }
    product.count += 1;
    if (row.value_usd !== null) product.value = (product.value ?? 0) + Number(row.value_usd);
  }
  return [...products.values()].sort((a, b) =>
    Number(a.value === null) - Number(b.value === null)
    || (b.value ?? 0) - (a.value ?? 0)
    || b.count - a.count
    || a.name.localeCompare(b.name)
    || (a.hsCode ?? "").localeCompare(b.hsCode ?? ""),
  ).slice(0, 10);
}

function summarize(shipments: Shipment[], group: Group) {
  const months = new Map<string, number>();
  const rankings = new Map<string, { name: string; value: number }>();
  const buyers = new Set<string>();
  const suppliers = new Set<string>();
  let value = 0;
  let valuedRows = 0;
  for (const row of shipments) {
    const month = row.date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
    if (row.buyer) buyers.add(groupKey(row.buyer));
    if (row.supplier) suppliers.add(groupKey(row.supplier));
    if (row.value_usd === null) continue;
    const amount = Number(row.value_usd);
    value += amount;
    valuedRows += 1;
    const name = row[group];
    if (name) {
      const key = groupKey(name);
      rankings.set(key, { name, value: (rankings.get(key)?.value ?? 0) + amount });
    }
  }
  return {
    buyers: buyers.size,
    suppliers: suppliers.size,
    value,
    valuedRows,
    months: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({
      month: monthLabel.format(new Date(`${month}-01`)), count,
    })),
    rankings: [...rankings.entries()].sort(([, a], [, b]) => b.value - a.value).slice(0, 5),
  };
}

export default function TradeInsightsPage() {
  const chart = useChartColors();
  const [shipments, setShipments] = useState<Shipment[] | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [showImport, setShowImport] = useState(false);
  const [filters, setFilters] = useState(emptyFilters);
  const [group, setGroup] = useState<Group>("buyer");

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    tradeApi.shipments(controller.signal)
      .then(setShipments)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not load shipments");
      });
    return () => controller.abort();
  }, [version]);

  const { start, end, options } = useMemo(() => {
    let start = "", end = "";
    const names = { buyer: new Map<string, string>(), supplier: new Map<string, string>(), origin: new Map<string, string>() };
    for (const row of shipments ?? []) {
      if (!start || row.date < start) start = row.date;
      if (row.date > end) end = row.date;
      for (const { field } of groups) {
        const name = row[field];
        if (name) names[field].set(groupKey(name), name);
      }
    }
    const options = Object.fromEntries(groups.map(({ field }) => [
      field, [...names[field]].sort(([, a], [, b]) => a.localeCompare(b)),
    ]));
    return { start, end, options };
  }, [shipments]);

  const filtered = useMemo(() => {
    const terms = filters.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return (shipments ?? []).filter((row) => {
      const product = `${row.product} ${row.hs_code ?? ""}`.toLowerCase();
      return terms.every((term) => product.includes(term))
        && (!filters.start || row.date >= filters.start)
        && (!filters.end || row.date <= filters.end)
        && groups.every(({ field }) => !filters[field] || groupKey(row[field]) === filters[field]);
    });
  }, [shipments, filters]);
  const summary = useMemo(() => summarize(filtered, group), [filtered, group]);
  const selectedParty = filters.buyer && !filters.supplier ? "buyer"
    : filters.supplier && !filters.buyer ? "supplier" : null;
  const topProducts = useMemo(() => selectedParty ? rankProducts(filtered) : [], [filtered, selectedParty]);

  function changeFilter(key: keyof typeof filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Trade Insights</h1>
          <p className="text-sm text-muted mt-1">Explore buyers, suppliers and prices in the loaded shipment records.</p>
          {start && <p className="text-xs text-muted mt-1">Data coverage · {shortDate.format(new Date(start))} to {shortDate.format(new Date(end))}</p>}
        </div>
        {getTokenRole() === "admin" && (
          <button type="button" className="btn-ghost" aria-expanded={showImport} onClick={() => setShowImport(!showImport)}>
            <Upload size={16} /> {showImport ? "Hide import" : "Import workbooks"}
          </button>
        )}
      </div>
      {showImport && <ImportPanel onPublish={() => setVersion((current) => current + 1)} />}
      {error && (
        <div role="alert" className="card p-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-danger">{error}</span>
          <button type="button" className="btn-ghost" onClick={() => setVersion((current) => current + 1)}>Retry</button>
        </div>
      )}
      {!shipments && !error && <p role="status" className="text-sm text-muted">Loading shipments…</p>}
      {shipments?.length === 0 && <EmptyState title="No shipment data yet" description="Published shipment workbooks will appear here." />}
      {shipments && shipments.length > 0 && (
        <>
          <section className="card p-4 space-y-3" aria-labelledby="trade-filters-title">
            <div className="flex items-center justify-between">
              <h2 id="trade-filters-title" className="text-sm font-semibold">Filters</h2>
              <button type="button" className="text-xs text-accent hover:underline" onClick={() => setFilters(emptyFilters)}>Clear filters</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <label>
                <span className="label">Product or HS code</span>
                <input className="input" type="search" placeholder="e.g. dextrose or 17023000" value={filters.query} onChange={(event) => changeFilter("query", event.target.value)} />
              </label>
              {groups.map(({ field, label }) => (
                <label key={field} className="min-w-0">
                  <span className="label">{label}</span>
                  <select className="input truncate" value={filters[field]} onChange={(event) => changeFilter(field, event.target.value)}>
                    <option value="">All</option>
                    {options[field].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                  </select>
                </label>
              ))}
              <label>
                <span className="label">From date</span>
                <input className="input" type="date" max={filters.end || undefined} value={filters.start} onChange={(event) => changeFilter("start", event.target.value)} />
              </label>
              <label>
                <span className="label">To date</span>
                <input className="input" type="date" min={filters.start || undefined} value={filters.end} onChange={(event) => changeFilter("end", event.target.value)} />
              </label>
            </div>
          </section>

          {filtered.some((row) => row.value_basis === "CIF") && (
            <p className="text-xs text-muted">
              Value totals and rankings use amounts as reported, including CIF values where marked.
            </p>
          )}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Filtered overview">
            {[
              ["Shipment records", filtered.length.toLocaleString()],
              ["Reported value (USD)", summary.valuedRows > 0 ? usd.format(summary.value) : "—"],
              ["Distinct buyers", summary.buyers.toLocaleString()],
              ["Distinct suppliers", summary.suppliers.toLocaleString()],
            ].map(([label, value]) => (
              <div key={label} className="card p-4">
                <p className="text-xs text-muted">{label}</p>
                <p className="mt-1 text-base sm:text-xl font-semibold tabular-nums break-words">{value}</p>
                {label === "Reported value (USD)" && summary.valuedRows < filtered.length && (
                  <p className="text-xs text-muted mt-1">{filtered.length - summary.valuedRows} records without a reported value</p>
                )}
              </div>
            ))}
          </section>

          {filtered.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="card p-4 min-w-0" aria-label="Shipment records by month">
                <h2 className="text-sm font-semibold mb-4">Shipment records by month</h2>
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart data={summary.months} accessibilityLayer>
                    <XAxis dataKey="month" tick={{ fill: chart.axis, fontSize: 11 }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: chart.axis, fontSize: 11 }} width={35} tickLine={false} />
                    <Tooltip contentStyle={{ background: chart.tooltipBg, borderColor: chart.grid, color: chart.tooltipText }} />
                    <Bar name="Records" dataKey="count" fill={chart.line} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </section>
              <section className="card p-4 min-w-0" aria-label="Rankings by reported value">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold">Top by reported value</h2>
                  <select className="input w-auto" aria-label="Rank by" value={group} onChange={(event) => setGroup(event.target.value as Group)}>
                    {groups.map(({ field, label }) => <option key={field} value={field}>{label}</option>)}
                  </select>
                </div>
                {summary.rankings.length === 0 && <p className="text-sm text-muted">No reported values for this ranking.</p>}
                <ul className="divide-y divide-border">
                  {summary.rankings.map(([key, entry]) => (
                    <li key={key}>
                      <button type="button" className="w-full py-2 flex justify-between gap-3 text-left text-sm hover:text-accent" onClick={() => changeFilter(group, key)}>
                        <span className="break-words min-w-0">{entry.name}</span>
                        <span className="whitespace-nowrap tabular-nums">{usd.format(entry.value)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
          {selectedParty && (
            <section className="card p-4" aria-labelledby="top-trade-products">
              <h2 id="top-trade-products" className="text-sm font-semibold">
                {selectedParty === "buyer" ? "Top imported items" : "Top exported items"}
              </h2>
              <p className="text-xs text-muted mt-1">
                Ranked by total reported USD value. Items are grouped by shipment description and HS code.
              </p>
              {topProducts.length === 0 ? (
                <p className="text-sm text-muted mt-3">No items match these filters.</p>
              ) : (
                <ol className="list-decimal pl-6 mt-3 divide-y divide-border">
                  {topProducts.map((item) => (
                    <li key={item.key} className="pl-1 py-2 text-sm marker:text-muted">
                      <div className="flex justify-between gap-4">
                        <div className="min-w-0">
                          <p className="break-words">{item.name}</p>
                          <p className="text-xs text-muted mt-1">
                            {item.hsCode && `HS ${item.hsCode} · `}{item.count} {item.count === 1 ? "record" : "records"}
                          </p>
                        </div>
                        <span className="whitespace-nowrap tabular-nums">
                          {item.value === null ? "—" : usd.format(item.value)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
          <ShipmentTable shipments={filtered} />
        </>
      )}
    </div>
  );
}
