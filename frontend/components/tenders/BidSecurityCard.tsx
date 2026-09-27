"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import type { BidSecurity, BidSecurityItem } from "@/lib/types";

const rs = (v: number | null) =>
  v == null ? "—" : `Rs. ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Bid bonds: pick the items USECTA is bidding on; shows each item's bid
 *  security amount and the total. */
export default function BidSecurityCard({ tenderId }: { tenderId: string }) {
  const [data, setData] = useState<BidSecurity | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getBidSecurity(tenderId).then(setData).catch((e) => setError(e.message));
  }, [tenderId]);

  async function update(item: BidSecurityItem, body: { selected?: boolean; amount?: number | null }) {
    setError(null);
    try {
      setData(await api.updateBidSecurity(tenderId, item.id, body));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
  }

  if (!data) {
    return <div className="card p-5 text-sm text-muted">{error ?? "Loading bid bonds…"}</div>;
  }

  const selected = data.items.filter((i) => i.selected);
  const available = data.items.filter((i) => !i.selected);

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-primary">Bid Bonds</h2>
        {data.items.length > 0 && (
          <select className="input !w-auto min-w-[280px] text-sm" value=""
            onChange={(e) => {
              const item = data.items.find((i) => i.id === e.target.value);
              if (item) update(item, { selected: true });
            }}>
            <option value="">Select item number…</option>
            {available.map((i) => (
              <option key={i.id} value={i.id}>
                #{i.item_number ?? "—"} — {i.name.length > 60 ? `${i.name.slice(0, 60)}…` : i.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {data.items.length === 0 ? (
        <p className="p-5 text-sm text-muted">Add the tender&apos;s items first.</p>
      ) : selected.length === 0 ? (
        <p className="p-5 text-sm text-muted">Select the items USECTA is bidding on to see the bid bonds needed.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2 font-medium w-20">Item No.</th>
                <th className="px-5 py-2 font-medium">Item</th>
                <th className="px-5 py-2 font-medium text-right">Bid bond</th>
                <th className="px-2 py-2 w-8" />
              </tr>
            </thead>
            <tbody>
              {selected.map((i) => (
                <tr key={i.id} className="border-t border-border">
                  <td className="px-5 py-2.5 mono text-muted">{i.item_number ?? "—"}</td>
                  <td className="px-5 py-2.5 text-primary cell-wrap">{i.name}</td>
                  <td className="px-5 py-2.5 mono text-primary text-right whitespace-nowrap">
                    {i.amount != null ? rs(i.amount) : (
                      <input className="input !w-32 text-right mono text-xs" type="number" min="0" placeholder="Amount"
                        onBlur={(e) => e.target.value && update(i, { amount: Number(e.target.value) })} />
                    )}
                  </td>
                  <td className="px-2 py-2.5">
                    <button className="text-muted hover:text-danger" title="Remove" onClick={() => update(i, { selected: false })}>
                      <X size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border">
                <td className="px-5 py-3 text-muted" colSpan={2}>
                  Total bid bond ({selected.length} item{selected.length === 1 ? "" : "s"})
                </td>
                <td className="px-5 py-3 mono text-primary font-semibold text-right whitespace-nowrap">
                  {rs(data.selected_total)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {error && <p className="px-5 pb-3 text-sm text-danger">{error}</p>}
    </div>
  );
}
