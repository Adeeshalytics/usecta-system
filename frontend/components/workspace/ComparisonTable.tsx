"use client";

import { useState } from "react";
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
  onSaveNotes,
}: {
  items: ItemComparison[];
  onOpenDrawer: (item: ItemComparison) => void;
  onAddQuote: (item: ItemComparison) => void;
  onSelectQuote: (quoteId: string) => void;
  onSaveNotes: (item: ItemComparison, notes: string) => Promise<void>;
}) {
  const { hist } = useCurrency();
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm min-w-[1100px]">
        <thead>
          <tr className="text-left text-muted text-xs uppercase tracking-wide">
            <th className="px-4 py-2.5 font-medium w-10">#</th>
            <th className="px-4 py-2.5 font-medium">Item</th>
            <th className="px-4 py-2.5 font-medium">Qty</th>
            <th className="px-4 py-2.5 font-medium">Std</th>
            <th className="px-4 py-2.5 font-medium">Historical Lowest</th>
            <th className="px-4 py-2.5 font-medium">Previous Tender Lowest</th>
            <th className="px-4 py-2.5 font-medium min-w-[300px]">
              Trader Quotes
            </th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium min-w-[180px]">Notes</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            const selected = it.quotes.find((q) => q.selected);
            const itemStatus = selected?.status ?? "no_history";
            const prev = it.previous_tender_lowest;
            return (
              <tr key={it.tender_item_id} className="border-t border-border align-top">
                <td className="px-4 py-3 text-muted mono">
                  {it.item_number ?? "—"}
                </td>
                <td className="px-4 py-3 cell-wrap">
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
                      <div className="mono text-success group-hover:underline whitespace-nowrap">
                        {it.lowest_price_detail?.price_original != null
                          ? formatMoney(it.lowest_price_detail.price_original, it.lowest_price_detail.currency ?? "")
                          : hist(it.historical_lowest_usd, it.historical_lowest)}
                      </div>
                      <div className="text-[11px] text-muted">
                        {it.historical_records} rec ·{" "}
                        {it.lowest_price_detail?.tender_reference ?? "—"}
                      </div>
                    </button>
                  ) : (
                    <span className="text-muted text-xs">No history</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {prev ? (
                    <div>
                      <div className="mono text-primary whitespace-nowrap">
                        {prev.price_original != null
                          ? formatMoney(prev.price_original, prev.currency ?? "")
                          : hist(prev.price_usd, prev.price_lkr)}
                      </div>
                      <div className="text-[11px] text-muted">
                        {prev.tender_reference}
                        {prev.local_agent_name ? ` · ${prev.local_agent_name}` : ""}
                      </div>
                    </div>
                  ) : (
                    <span className="text-muted text-xs">—</span>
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
                        lowest={it.historical_lowest_usd}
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
                  <TrafficLight status={itemStatus} showLabel />
                </td>
                <td className="px-4 py-3">
                  <NotesCell value={it.notes} onSave={(v) => onSaveNotes(it, v)} />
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
  return (
    <div className="flex items-center gap-2" title={q.notes ?? undefined}>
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
      <div className="w-32 shrink-0">
        <div className="text-xs text-primary truncate">
          {q.trader_name ?? "—"}
        </div>
        <div className="mono text-[11px] text-muted">
          {formatMoney(q.unit_price, q.currency)}
        </div>
      </div>
      <div className="flex-1 min-w-[60px]">
        <PriceBar price={q.unit_price_usd} lowest={lowest} status={q.status} />
      </div>
      <TrafficLight status={q.status} />
    </div>
  );
}

/** Click to edit; saves on Enter or when the box loses focus. */
function NotesCell({ value, onSave }: { value: string | null; onSave: (v: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? "");
  const [saving, setSaving] = useState(false);

  async function save() {
    setEditing(false);
    if (text.trim() === (value ?? "")) return;
    setSaving(true);
    try {
      await onSave(text);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <textarea
        autoFocus
        rows={3}
        className="input text-xs"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") {
            setText(value ?? "");
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <button
      onClick={() => {
        setText(value ?? "");
        setEditing(true);
      }}
      className="text-left text-xs w-full min-h-[1.5rem] whitespace-pre-line hover:text-accent"
      title="Click to edit"
    >
      {saving ? (
        <span className="text-muted">Saving…</span>
      ) : value ? (
        <span className="text-primary">{value}</span>
      ) : (
        <span className="text-muted">+ Add note</span>
      )}
    </button>
  );
}
