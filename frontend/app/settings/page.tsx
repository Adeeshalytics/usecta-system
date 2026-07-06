"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { ExchangeRate, NotificationPrefs } from "@/lib/types";
import { formatDate } from "@/lib/utils";

const PREF_LABELS: Record<keyof NotificationPrefs, string> = {
  deadline: "Tender deadline approaching (14/7/3/1 day)",
  bid_bond_expiry: "Bid bond expiry approaching (30/14 days)",
  doc_expiry: "Document expiry approaching (30 days)",
  quote_missing: "Items still missing trader quotes (7 days out)",
};

function NotificationPrefsCard() {
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);

  useEffect(() => {
    api.getNotificationPrefs().then(setPrefs).catch(() => setPrefs(null));
  }, []);

  async function toggle(key: keyof NotificationPrefs) {
    if (!prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    await api.updateNotificationPrefs({ [key]: next[key] });
  }

  if (!prefs) return null;

  return (
    <div className="card">
      <div className="px-5 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-primary">
          Notification preferences
        </h2>
      </div>
      <div className="p-5 space-y-3">
        {(Object.keys(PREF_LABELS) as (keyof NotificationPrefs)[]).map((key) => (
          <label
            key={key}
            className="flex items-center justify-between text-sm text-primary"
          >
            <span>{PREF_LABELS[key]}</span>
            <input
              type="checkbox"
              checked={prefs[key]}
              onChange={() => toggle(key)}
              className="h-4 w-4"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    from_currency: "USD",
    rate: "",
    rate_date: new Date().toISOString().slice(0, 10),
  });
  const [saving, setSaving] = useState(false);

  function load() {
    api
      .listRates()
      .then(setRates)
      .finally(() => setLoading(false));
  }

  useEffect(load, []);

  async function addRate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.rate) return;
    setSaving(true);
    try {
      await api.addRate({
        from_currency: form.from_currency.toUpperCase(),
        to_currency: "LKR",
        rate: parseFloat(form.rate),
        rate_date: form.rate_date,
      });
      setForm({ ...form, rate: "" });
      load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-lg font-semibold text-primary">Settings</h1>
        <p className="text-sm text-muted">
          Exchange rates power all LKR conversions. Toggle which alerts you
          receive below.
        </p>
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Exchange rates (→ LKR)
          </h2>
        </div>
        <form
          onSubmit={addRate}
          className="px-5 py-4 border-b border-border grid grid-cols-4 gap-3 items-end bg-bg/40"
        >
          <div>
            <label className="label">Currency</label>
            <select
              className="input"
              value={form.from_currency}
              onChange={(e) =>
                setForm({ ...form, from_currency: e.target.value })
              }
            >
              {["USD", "EUR", "INR", "GBP", "CNY"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Rate (1 unit = ? LKR)</label>
            <input
              className="input mono"
              type="number"
              step="any"
              value={form.rate}
              onChange={(e) => setForm({ ...form, rate: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Date</label>
            <input
              className="input"
              type="date"
              value={form.rate_date}
              onChange={(e) => setForm({ ...form, rate_date: e.target.value })}
            />
          </div>
          <button className="btn-primary justify-center" disabled={saving}>
            <Plus size={16} /> Add
          </button>
        </form>

        {loading ? (
          <div className="p-5 text-sm text-muted">Loading…</div>
        ) : rates.length === 0 ? (
          <div className="p-5 text-sm text-muted">
            No rates yet. Add at least one (e.g. USD) so foreign-currency quotes
            convert to LKR.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2 font-medium">Currency</th>
                <th className="px-5 py-2 font-medium">Rate (LKR)</th>
                <th className="px-5 py-2 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-5 py-3 mono text-primary">
                    {r.from_currency} → {r.to_currency}
                  </td>
                  <td className="px-5 py-3 mono text-primary">{r.rate}</td>
                  <td className="px-5 py-3 text-muted">
                    {formatDate(r.rate_date)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <NotificationPrefsCard />
    </div>
  );
}
