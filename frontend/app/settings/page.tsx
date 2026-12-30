"use client";

import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import ChangePassword from "@/components/ChangePassword";
import type { ExchangeRate, NotificationPrefs } from "@/lib/types";
import { formatDate } from "@/lib/utils";

const PREF_LABELS: Record<keyof NotificationPrefs, string> = {
  deadline: "Tender deadline approaching (14/7/3/1 day)",
  bid_bond_expiry: "Bid bond expiry approaching (30/14 days)",
  doc_expiry: "Document expiry approaching (30 days)",
  quote_missing: "Items still missing trader quotes (7 days out)",
  supplier_portal: "Supplier portal: new offers, documents to review, supplier messages, new suppliers",
  buyer_request: "Buyer portal: new buyer requests, accepted quotes, new buyers",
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

const HISTORY_ROWS = 15;
const ORDER = ["USD", "EUR", "GBP", "INR", "CNY"];

function sourceLabel(source: string | null) {
  return !source || source === "manual" ? "Entered by hand" : source;
}

export default function SettingsPage() {
  const [rates, setRates] = useState<ExchangeRate[]>([]);
  const [latest, setLatest] = useState<ExchangeRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState({
    from_currency: "USD",
    rate: "",
    rate_date: new Date().toISOString().slice(0, 10),
  });
  const [saving, setSaving] = useState(false);

  function load() {
    Promise.all([api.listRates(), api.latestRates()])
      .then(([all, current]) => {
        setRates(all);
        setLatest(current);
      })
      .finally(() => setLoading(false));
  }

  async function refresh() {
    setRefreshing(true);
    setMsg(null);
    try {
      const r = await api.refreshRates();
      setMsg({
        ok: true,
        text: r.added
          ? `Added ${r.added} rate${r.added === 1 ? "" : "s"} for ${formatDate(r.rate_date)} from ${r.source}.`
          : `Already up to date (latest rates: ${formatDate(r.rate_date)}).`,
      });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not update" });
    } finally {
      setRefreshing(false);
    }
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
          Your password, the exchange rates behind all LKR conversions, and
          which alerts you receive.
        </p>
      </div>

      <ChangePassword />

      <div className="card">
        <div className="px-5 py-3 border-b border-border flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-primary">
              Exchange rates (→ LKR)
            </h2>
            <p className="text-[11px] text-muted max-w-md">
              Updated automatically every week from the internet (market rates). A rate you
              add by hand, e.g. your bank&apos;s, replaces the automatic one for that date.
            </p>
          </div>
          <button className="btn-ghost" onClick={refresh} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Updating…" : "Update now"}
          </button>
          {msg && (
            <p className={`w-full text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>
          )}
        </div>
        {latest.length > 0 && (
          <div className="px-5 py-4 border-b border-border flex flex-wrap gap-3">
            {[...latest].sort((a, b) => ORDER.indexOf(a.from_currency) - ORDER.indexOf(b.from_currency)).map((r) => (
              <div key={r.id} className="rounded-md border border-border px-3 py-2 min-w-[120px]">
                <div className="text-[11px] text-muted mono">1 {r.from_currency} =</div>
                <div className="mono text-primary">
                  {Number(r.rate).toLocaleString("en-US", { maximumFractionDigits: 2 })} LKR
                </div>
                <div className="text-[10px] text-muted">{formatDate(r.rate_date)}</div>
              </div>
            ))}
          </div>
        )}
        <form
          onSubmit={addRate}
          className="px-5 py-4 border-b border-border grid grid-cols-2 sm:grid-cols-4 gap-3 items-end bg-bg/40"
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
            <label className="label">Add by hand: 1 unit = ? LKR</label>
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
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted text-xs uppercase tracking-wide">
                  <th className="px-5 py-2 font-medium">Currency</th>
                  <th className="px-5 py-2 font-medium">Rate (LKR)</th>
                  <th className="px-5 py-2 font-medium">Date</th>
                  <th className="px-5 py-2 font-medium">Source</th>
                </tr>
              </thead>
              <tbody>
                {(showAll ? rates : rates.slice(0, HISTORY_ROWS)).map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-5 py-3 mono text-primary">
                      {r.from_currency} → {r.to_currency}
                    </td>
                    <td className="px-5 py-3 mono text-primary">{r.rate}</td>
                    <td className="px-5 py-3 text-muted">
                      {formatDate(r.rate_date)}
                    </td>
                    <td className="px-5 py-3 text-muted text-xs">{sourceLabel(r.source)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rates.length > HISTORY_ROWS && (
          <button className="w-full px-5 py-2 border-t border-border text-xs text-accent hover:underline"
            onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show fewer" : `Show all ${rates.length} rates`}
          </button>
        )}
      </div>

      <NotificationPrefsCard />
    </div>
  );
}
