"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import type { ItemComparison, Trader } from "@/lib/types";

const CURRENCIES = ["USD", "EUR", "INR", "LKR"];

export default function QuoteEntryForm({
  tenderId,
  item,
  onClose,
  onSaved,
}: {
  tenderId: string;
  item: ItemComparison;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [traders, setTraders] = useState<Trader[]>([]);
  const [form, setForm] = useState({
    trader: "",
    unit_price: "",
    currency: "USD",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listTraders().then(setTraders).catch(() => setTraders([]));
  }, []);

  function set(k: keyof typeof form, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  // A name picked from the list (any case) uses that trader; anything else is a new trader.
  const typed = form.trader.trim();
  const known = traders.find((t) => t.company_name.toLowerCase() === typed.toLowerCase());

  async function save() {
    if (!form.unit_price) {
      setError("Enter a unit price");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.addQuote(tenderId, {
        tender_item_id: item.tender_item_id,
        trader_id: known?.id ?? null,
        trader_name: known ? null : typed || null,
        unit_price: parseFloat(form.unit_price),
        currency: form.currency,
        notes: form.notes.trim() || null,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add quote");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="card w-full max-w-lg">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div>
            <div className="text-sm font-medium text-primary">Add trader quote</div>
            <div className="text-[11px] text-muted">{item.item_name}</div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="label">Trader</label>
            <input
              className="input"
              list="trader-names"
              value={form.trader}
              onChange={(e) => set("trader", e.target.value)}
              placeholder="Type a name or pick from the list"
              autoFocus
            />
            <datalist id="trader-names">
              {traders.map((t) => (
                <option key={t.id} value={t.company_name} />
              ))}
            </datalist>
            {typed && !known && (
              <p className="text-[11px] text-muted mt-1">
                New trader: &ldquo;{typed}&rdquo; will be added to Traders.
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Unit price *</label>
              <input
                className="input mono"
                type="number"
                step="any"
                value={form.unit_price}
                onChange={(e) => set("unit_price", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Currency</label>
              <select
                className="input"
                value={form.currency}
                onChange={(e) => set("currency", e.target.value)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea
              className="input"
              rows={2}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="e.g. manufacturer, lead time, validity"
            />
          </div>
          {error && <div className="text-sm text-danger">{error}</div>}
        </div>
        <div className="flex gap-3 px-5 py-3 border-t border-border">
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Add quote"}
          </button>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
