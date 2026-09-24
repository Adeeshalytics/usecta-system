"use client";

import { Plus, Check } from "lucide-react";
import type { ItemComparison, QuoteComparison } from "@/lib/types";
import { useCurrency } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";
import PriceBar from "./PriceBar";
import TrafficLight from "./TrafficLight";

export default function ComparisonTable({
  items,
  onOpenDrawer,
  onAddQuote,
  onSelectQuote,
}: {
  items: ItemComparison[];
  onOpenDrawer: (item: ItemComparison) => void;
  onAddQuote: (item: ItemComparison) => void;
  onSelectQuote: (quoteId: string) => void;
}) {
  const { money } = useCurrency();
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm min-w-[900px]">
        <thead>
          <tr className="text-left text-muted text-xs uppercase tracking-wide">
            <th className="px-4 py-2.5 font-medium w-10">#</th>
            <th className="px-4 py-2.5 font-medium">Item</th>
            <th className="px-4 py-2.5 font-medium">Qty</th>
            <th className="px-4 py-2.5 font-medium">Std</th>
            <th className="px-4 py-2.5 font-medium">Historical Lowest</th>
            <th className="px-4 py-2.5 font-medium min-w-[320px]">
              Trader Quotes
            </th>
            <th className="px-4 py-2.5 font-medium">Your Bid</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const selected = it.quotes.find((q) => q.selected);
            const itemStatus = selected?.status ?? "no_history";
            return (
              <tr key={it.tender_item_id} className="border-t border-border align-top">
                <td className="px-4 py-3 text-muted mono">
                  {it.item_number ?? "—"}
                </td>
                <td className="px-4 py-3">
                  <div className="text-primary">{it.item_name}</div>
                  {it.unit && (
                    <div className="text-[11px] text-muted">{it.unit}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-muted mono">
                  {it.quantity ?? "—"}
                </td>
                <td className="px-4 py-3 text-muted">{it.standard ?? "—"}</td>
                <td className="px-4 py-3">
                  {it.historical_lowest != null ? (
                    <button
                      onClick={() => onOpenDrawer(it)}
                      className="text-left group"
                    >
                      <div className="mono text-success group-hover:underline">
                        {it.lowest_price_detail?.price_original != null
                          ? formatMoney(it.lowest_price_detail.price_original, it.lowest_price_detail.currency ?? "")
                          : money(it.historical_lowest)}
                      </div>
                      <div className="text-[11px] text-muted">
                        {it.historical_records} rec ·{" "}
                        {it.lowest_price_detail?.local_agent_name ?? "—"}
                      </div>
                    </button>
                  ) : (
                    <span className="text-muted text-xs">No history</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="space-y-2">
                    {it.quotes.length === 0 && (
                      <span className="text-xs text-muted">No quotes yet</span>
                    )}
                    {it.quotes.map((q) => (
                      <QuoteRow
                        key={q.id}
                        q={q}
                        lowest={it.historical_lowest}
                        onSelect={() => onSelectQuote(q.id)}
                      />
                    ))}
                    <button
                      onClick={() => onAddQuote(it)}
                      className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                    >
                      <Plus size={12} /> Add quote
                    </button>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {selected ? (
                    <span className="mono text-primary">
                      {money(it.selected_bid_price_lkr)}
                    </span>
                  ) : (
                    <span className="text-muted text-xs">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <TrafficLight status={itemStatus} showLabel />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function QuoteRow({
  q,
  lowest,
  onSelect,
}: {
  q: QuoteComparison;
  lowest: number | null;
  onSelect: () => void;
}) {
  const { money } = useCurrency();
  return (
    <div className="flex items-center gap-2">
      <button
        onClick={onSelect}
        title={q.selected ? "Selected" : "Select this trader"}
        className={`shrink-0 w-4 h-4 rounded-full border flex items-center justify-center ${
          q.selected
            ? "bg-accent border-accent"
            : "border-border hover:border-accent"
        }`}
      >
        {q.selected && <Check size={11} className="text-white" />}
      </button>
      <div className="w-28 shrink-0">
        <div className="mono text-xs text-primary truncate">
          {q.trader_name ?? "—"}
        </div>
        <div className="mono text-[11px] text-muted">
          {money(q.your_bid_price_lkr ?? q.unit_price_lkr)}
        </div>
      </div>
      <div className="flex-1 min-w-[60px]">
        <PriceBar
          price={q.your_bid_price_lkr ?? q.unit_price_lkr}
          lowest={lowest}
          status={q.status}
        />
      </div>
      <TrafficLight status={q.status} />
    </div>
  );
}
