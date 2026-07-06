"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, RefreshCw, MessageCircle } from "lucide-react";
import { api } from "@/lib/api";
import type { Manufacturer, TraderDetail } from "@/lib/types";
import { formatMoney } from "@/lib/utils";
import { useCurrency } from "@/lib/currency";
import ScoreGauge from "@/components/shared/ScoreGauge";

function num(v: string | null): number | null {
  return v == null ? null : parseFloat(v);
}

export default function TraderDetailPage() {
  const { id } = useParams() as { id: string };
  const { money } = useCurrency();
  const [trader, setTrader] = useState<TraderDetail | null>(null);
  const [allMfrs, setAllMfrs] = useState<Manufacturer[]>([]);
  const [loading, setLoading] = useState(true);
  const [recalcing, setRecalcing] = useState(false);
  const [linkId, setLinkId] = useState("");

  function load() {
    api
      .getTrader(id)
      .then(setTrader)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    api.listManufacturers().then(setAllMfrs).catch(() => setAllMfrs([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function recalc() {
    setRecalcing(true);
    try {
      await api.recalcTraderScore(id);
      load();
    } finally {
      setRecalcing(false);
    }
  }

  async function link() {
    if (!linkId) return;
    await api.linkManufacturer(id, linkId);
    setLinkId("");
    load();
  }

  if (loading) return <div className="text-sm text-muted">Loading…</div>;
  if (!trader)
    return <div className="text-sm text-danger">Trader not found.</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      <Link
        href="/traders"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to traders
      </Link>

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold text-primary">
            {trader.company_name}
          </h1>
          <p className="text-sm text-muted mt-1">
            {trader.contact_person ?? "—"} · {trader.country ?? "—"}
          </p>
          <div className="flex gap-3 mt-2 text-sm">
            {trader.email && (
              <a href={`mailto:${trader.email}`} className="text-accent">
                {trader.email}
              </a>
            )}
            {trader.phone && (
              <span className="text-muted mono">{trader.phone}</span>
            )}
            {trader.whatsapp && (
              <a
                href={`https://wa.me/${trader.whatsapp.replace(/[^0-9]/g, "")}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-success"
              >
                <MessageCircle size={14} /> WhatsApp
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-medium text-primary">Performance</h2>
          <button
            onClick={recalc}
            className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
            disabled={recalcing}
          >
            <RefreshCw size={13} className={recalcing ? "animate-spin" : ""} />
            Recalculate
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <ScoreGauge value={num(trader.response_rate)} label="Response Rate" />
          <ScoreGauge
            value={num(trader.doc_punctuality_rate)}
            label="Doc Punctuality"
          />
          <ScoreGauge
            value={num(trader.price_competitiveness_rate)}
            label="Price Competitiveness"
          />
          <ScoreGauge
            value={num(trader.reliability_score)}
            label="Reliability"
          />
        </div>
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Linked manufacturers
          </h2>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex gap-2">
            <select
              className="input"
              value={linkId}
              onChange={(e) => setLinkId(e.target.value)}
            >
              <option value="">— Select manufacturer to link —</option>
              {allMfrs.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <button className="btn-primary" onClick={link}>
              Link
            </button>
          </div>
          {trader.manufacturers.length === 0 ? (
            <p className="text-sm text-muted">No linked manufacturers.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {trader.manufacturers.map((m) => (
                <Link
                  key={m.id}
                  href={`/manufacturers/${m.id}`}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-border/50 text-sm text-primary hover:bg-border"
                >
                  {m.name}
                  {m.gmp_status && (
                    <span
                      className={`text-[10px] ${
                        m.gmp_status === "valid"
                          ? "text-success"
                          : m.gmp_status === "expired"
                          ? "text-danger"
                          : "text-muted"
                      }`}
                    >
                      {m.gmp_status}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Quote history ({trader.quote_history.length})
          </h2>
        </div>
        {trader.quote_history.length === 0 ? (
          <div className="p-5 text-sm text-muted">No quotes recorded yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2 font-medium">Tender</th>
                <th className="px-5 py-2 font-medium">Item</th>
                <th className="px-5 py-2 font-medium">Quote</th>
                <th className="px-5 py-2 font-medium">Your Bid</th>
                <th className="px-5 py-2 font-medium">Selected</th>
              </tr>
            </thead>
            <tbody>
              {trader.quote_history.map((q) => (
                <tr key={q.id} className="border-t border-border">
                  <td className="px-5 py-3 mono text-accent">
                    {q.tender_reference ?? "—"}
                  </td>
                  <td className="px-5 py-3 text-primary">
                    {q.item_name ?? "—"}
                  </td>
                  <td className="px-5 py-3 mono text-muted">
                    {formatMoney(q.unit_price, q.currency ?? "")}
                  </td>
                  <td className="px-5 py-3 mono text-primary">
                    {money(q.your_bid_price_lkr)}
                  </td>
                  <td className="px-5 py-3">
                    {q.selected ? (
                      <span className="text-success text-xs">✓ selected</span>
                    ) : (
                      <span className="text-muted text-xs">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
