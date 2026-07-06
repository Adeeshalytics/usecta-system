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
    trader_id: "",
    unit_price: "",
    currency: "USD",
    your_margin_pct: "15",
    freight_estimate_lkr: "",
    customs_duty_pct: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listTraders().then(setTraders).catch(() => setTraders([]));
  }, []);

  function set(k: string, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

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
        trader_id: form.trader_id || null,
        unit_price: parseFloat(form.unit_price),
        currency: form.currency,
        your_margin_pct: form.your_margin_pct
          ? parseFloat(form.your_margin_pct)
          : null,
        freight_estimate_lkr: form.freight_estimate_lkr
          ? parseFloat(form.freight_estimate_lkr)
          : null,
        customs_duty_pct: form.customs_duty_pct
          ? parseFloat(form.customs_duty_pct)
          : null,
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
            <select
              className="input"
              value={form.trader_id}
              onChange={(e) => set("trader_id", e.target.value)}
            >
              <option value="">— Select trader (optional) —</option>
              {traders.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.company_name}
                </option>
              ))}
            </select>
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
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="label">Margin %</label>
              <input
                className="input mono"
                type="number"
                step="any"
                value={form.your_margin_pct}
                onChange={(e) => set("your_margin_pct", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Freight LKR</label>
              <input
                className="input mono"
                type="number"
                step="any"
                value={form.freight_estimate_lkr}
                onChange={(e) => set("freight_estimate_lkr", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Duty %</label>
              <input
                className="input mono"
                type="number"
                step="any"
                value={form.customs_duty_pct}
                onChange={(e) => set("customs_duty_pct", e.target.value)}
              />
            </div>
          </div>
          <p className="text-[11px] text-muted">
            Bid price is computed in LKR using the latest exchange rate for the
            chosen currency. Add rates in Settings if a foreign-currency quote
            shows no LKR value.
          </p>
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
