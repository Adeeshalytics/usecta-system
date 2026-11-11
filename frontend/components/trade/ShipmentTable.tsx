"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { Shipment } from "@/lib/trade";
import ShipmentDetails from "./ShipmentDetails";

const PAGE_SIZE = 25;
const columns = [
  ["date", "Date"],
  ["product", "Product"],
  ["buyer", "Buyer"],
  ["supplier", "Supplier"],
  ["origin", "Origin"],
  ["std_quantity", "Standard quantity"],
  ["std_rate_usd", "Standard rate (USD)"],
  ["value_usd", "Value (USD)"],
] as const;
type Column = typeof columns[number][0];
const numeric = new Set<Column>(["std_quantity", "std_rate_usd", "value_usd"]);
const formatNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 15 });

function compare(a: Shipment, b: Shipment, key: Column, ascending: boolean) {
  const first = a[key], second = b[key];
  if (first === null) return second === null ? 0 : 1;
  if (second === null) return -1;
  const order = numeric.has(key) ? Number(first) - Number(second) : first.localeCompare(second);
  return ascending ? order : -order;
}

export default function ShipmentTable({ shipments }: { shipments: Shipment[] }) {
  const [sort, setSort] = useState<{ key: Column; ascending: boolean }>({ key: "date", ascending: false });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Shipment | null>(null);
  useEffect(() => setPage(0), [shipments]);
  const ordered = useMemo(
    () => [...shipments].sort((a, b) => compare(a, b, sort.key, sort.ascending)),
    [shipments, sort],
  );
  const pageCount = Math.ceil(ordered.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const first = currentPage * PAGE_SIZE;

  function sortBy(key: Column) {
    setSort((current) => ({ key, ascending: current.key === key ? !current.ascending : key !== "date" && !numeric.has(key) }));
    setPage(0);
  }

  return (
    <section className="card" aria-labelledby="shipments-heading">
      <div className="p-5">
        <h2 id="shipments-heading" className="text-sm font-semibold">Shipments</h2>
        <p className="text-xs text-muted mt-1">Compare rates for the same product grade, form and unit. The records include both samples and bulk orders.</p>
      </div>
      {ordered.length === 0 ? (
        <p className="border-t p-5 text-sm text-muted">No shipments match these filters.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-y bg-bg text-xs text-muted">
                <tr>
                  {columns.map(([key, label]) => (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={sort.key === key ? (sort.ascending ? "ascending" : "descending") : undefined}
                      className={numeric.has(key) ? "px-4 py-3 text-right whitespace-nowrap" : "px-4 py-3 whitespace-nowrap"}
                    >
                      <button type="button" className="inline-flex items-center gap-1 hover:text-primary" onClick={() => sortBy(key)}>
                        {label}
                        {sort.key === key && (sort.ascending ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ordered.slice(first, first + PAGE_SIZE).map((row) => (
                  <tr key={row.id} className="align-top hover:bg-bg/60">
                    {columns.map(([key]) => {
                      const value = row[key];
                      if (key === "product") {
                        return (
                          <td key={key} className="px-4 py-3 cell-wrap min-w-56 max-w-xs">
                            <button type="button" onClick={() => setSelected(row)} className="text-left text-accent hover:underline">
                              <span className="line-clamp-2">{row.product}</span>
                            </button>
                            <p className="text-xs text-muted mt-1">{row.hs_code}</p>
                          </td>
                        );
                      }
                      if (numeric.has(key)) {
                        const unit = key === "std_quantity" ? row.std_unit : key === "std_rate_usd" && row.std_unit ? `/ ${row.std_unit}` : "";
                        return (
                          <td key={key} className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                            {value == null ? "—" : <>{formatNumber.format(Number(value))} <span className="text-xs text-muted">{unit}</span></>}
                            {key === "value_usd" && value != null && row.value_basis && (
                              <span className="block text-xs text-muted">{row.value_basis}</span>
                            )}
                          </td>
                        );
                      }
                      return <td key={key} className="px-4 py-3">{value ?? "—"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted">
            <span>Showing {first + 1}–{Math.min(first + PAGE_SIZE, ordered.length)} of {ordered.length.toLocaleString()} records</span>
            {pageCount > 1 && (
              <div className="flex gap-2">
                <button type="button" className="btn-ghost disabled:opacity-50" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
                <button type="button" className="btn-ghost disabled:opacity-50" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
              </div>
            )}
          </div>
        </>
      )}
      {selected && <ShipmentDetails shipment={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
