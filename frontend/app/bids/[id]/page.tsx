"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Search } from "lucide-react";
import { bidsApi, lkr, price, type BidRow, type BidRowUpdate, type BidSheet } from "@/lib/bids";
import { cn, formatDate } from "@/lib/utils";
import CountdownBadge from "@/components/shared/CountdownBadge";
import TrafficLight from "@/components/workspace/TrafficLight";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "priced", label: "Priced" },
  { key: "bidding", label: "Bidding" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

export default function BidSheetPage() {
  const { id } = useParams() as { id: string };
  const [sheet, setSheet] = useState<BidSheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [margin, setMargin] = useState("");

  useEffect(() => {
    bidsApi
      .sheet(id)
      .then((s) => {
        setSheet(s);
        setMargin(s.default_margin_pct == null ? "" : String(s.default_margin_pct));
      })
      .catch((e) => setError(e.message));
  }, [id]);

  async function run(fn: () => Promise<BidSheet>) {
    setError(null);
    try {
      setSheet(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    }
  }

  const updateItem = (row: BidRow, body: BidRowUpdate) =>
    run(() => bidsApi.updateItem(id, row.tender_item_id, body));

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (sheet?.rows ?? []).filter(
      (r) =>
        (filter === "all" || (filter === "priced" ? r.bid_price != null : r.bidding)) &&
        (!needle || r.item_name.toLowerCase().includes(needle) || String(r.item_number) === needle)
    );
  }, [sheet, filter, q]);

  if (!sheet) {
    return <div className={error ? "text-sm text-danger" : "text-sm text-muted"}>{error ?? "Loading…"}</div>;
  }

  const t = sheet.totals;
  const usd = sheet.rates.find((r) => r.currency === "USD");
  const marginValue = margin.trim() === "" ? null : Number(margin);
  const marginChanged = marginValue !== sheet.default_margin_pct;
  const overrides = sheet.rows.filter((r) => !r.margin_is_default).length;
  const bonds = sheet.tender_type !== "private"; // private tenders have no bid bonds

  return (
    <div className="space-y-5">
      <Link href="/bids" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> My Bids
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-primary">
            My Bids · <span className="mono">{sheet.reference}</span>
          </h1>
          {sheet.status === "active" && <CountdownBadge date={sheet.closing_date} />}
        </div>
        <div className="flex gap-2">
          <Link href={`/tenders/${id}/workspace`} className="btn-ghost">Workspace</Link>
          <Link href={`/tenders/${id}`} className="btn-ghost">Tender</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Bidding on" value={`${t.bidding} of ${t.items}`} sub={`${t.priced} items priced`} />
        <Stat label="Our commission" value={lkr(t.commission_lkr)} sub="Items being bid on" tone="text-success" />
        {bonds && <Stat label="Bid bonds" value={lkr(t.bid_bond_lkr)} sub="Items being bid on" />}
        <Stat
          label="USD rate"
          value={usd ? `LKR ${usd.rate.toFixed(2)}` : "—"}
          sub={usd ? <>{formatDate(usd.rate_date)} · <Link href="/settings" className="hover:text-accent">Settings</Link></> : "Add a rate in Settings"}
        />
      </div>

      <div className="card p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label">Our margin (mark-up %)</label>
          <div className="flex items-center gap-2">
            <input className="input mono w-24" type="number" min="0" step="0.1" value={margin}
              onChange={(e) => setMargin(e.target.value)} placeholder="e.g. 8" />
            <button className="btn-primary" disabled={!marginChanged && overrides === 0}
              onClick={() => {
                if (overrides > 0 && !confirm(`Use ${margin || "no"}% for all items? ${overrides} item(s) with their own margin will change.`)) return;
                run(() => bidsApi.updateDefaults(id, { default_margin_pct: marginValue, apply_to_all: true }));
              }}>
              Apply to all items
            </button>
          </div>
        </div>
        <button className="btn-ghost" disabled={t.priced === 0}
          onClick={() => run(() => bidsApi.updateDefaults(id, { bid_on_priced: true }))}>
          Bid on all priced items
        </button>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div className="inline-flex max-w-full overflow-x-auto whitespace-nowrap rounded-md border border-border p-0.5">
            {FILTERS.map((f) => (
              <button key={f.key} onClick={() => setFilter(f.key)}
                className={cn("px-3 py-1.5 text-sm rounded transition-colors",
                  filter === f.key ? "bg-accent/10 text-accent" : "text-muted hover:text-primary")}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative w-56">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className="input pl-9" placeholder="Search items…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      {t.missing_rates.length > 0 && (
        <p className="text-sm text-warning">
          No exchange rate for {t.missing_rates.join(", ")}: commission can&apos;t be shown in LKR for those
          items. Add the rate in <Link href="/settings" className="underline">Settings</Link>.
        </p>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[1250px]">
          <thead>
            <tr className="text-left text-muted text-xs uppercase tracking-wide align-bottom">
              <th className="px-3 py-2.5 font-medium w-10" title="Bidding on this item">Bid</th>
              <th className="px-3 py-2.5 font-medium w-8">#</th>
              <th className="px-3 py-2.5 font-medium">Item</th>
              <th className="px-3 py-2.5 font-medium w-64">Supplier price</th>
              <th className="px-3 py-2.5 font-medium">Previous tender lowest</th>
              <th className="px-3 py-2.5 font-medium w-24">Margin %</th>
              <th className="px-3 py-2.5 font-medium">Our bid</th>
              <th className="px-3 py-2.5 font-medium">vs previous</th>
              <th className="px-3 py-2.5 font-medium text-right">Commission</th>
              {bonds && <th className="px-3 py-2.5 font-medium text-right">Bid bond</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Row key={r.tender_item_id} row={r} defaultMargin={sheet.default_margin_pct} bonds={bonds}
                onUpdate={(body) => updateItem(r, body)} />
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={bonds ? 10 : 9} className="px-3 py-6 text-muted">No items here.</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border">
              <td colSpan={8} className="px-3 py-3 text-right text-xs text-muted uppercase tracking-wide">
                Total for the {t.bidding} item{t.bidding === 1 ? "" : "s"} being bid on
              </td>
              <td className="px-3 py-3 text-right mono text-success font-medium">{lkr(t.commission_lkr)}</td>
              {bonds && <td className="px-3 py-3 text-right mono text-primary font-medium">{lkr(t.bid_bond_lkr)}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="label">{label}</div>
      <div className={cn("text-lg mono font-medium", tone ?? "text-primary")}>{value}</div>
      {sub && <div className="text-[11px] text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

function Row({ row: r, defaultMargin, bonds, onUpdate }: {
  row: BidRow;
  defaultMargin: number | null;
  bonds: boolean;
  onUpdate: (body: BidRowUpdate) => Promise<void>;
}) {
  const [margin, setMargin] = useState(r.margin_is_default ? "" : String(r.margin_pct ?? ""));
  useEffect(() => setMargin(r.margin_is_default ? "" : String(r.margin_pct ?? "")), [r.margin_pct, r.margin_is_default]);

  function saveMargin() {
    const next = margin.trim() === "" ? null : Number(margin);
    const current = r.margin_is_default ? null : r.margin_pct;
    if (next !== current && (next === null || !Number.isNaN(next))) onUpdate({ margin_pct: next });
  }

  const prev = r.previous_lowest;
  const hist = r.historical_lowest;
  return (
    <tr className={cn("border-t border-border align-top", r.bidding && "bg-accent/[0.04]")}>
      <td className="px-3 py-3">
        <input type="checkbox" className="mt-1" checked={r.bidding} title="Bidding on this item"
          onChange={(e) => onUpdate({ bidding: e.target.checked })} />
      </td>
      <td className="px-3 py-3 mono text-muted">{r.item_number ?? "—"}</td>
      <td className="px-3 py-3 max-w-[260px] cell-wrap">
        <div className="text-primary">{r.item_name}</div>
        <div className="text-[11px] text-muted mono">
          {r.quantity != null ? `${r.quantity.toLocaleString("en-US")} ${r.unit ?? ""}` : "No quantity"}
        </div>
      </td>
      <td className="px-3 py-3">
        <SupplierPrice row={r} onUpdate={onUpdate} />
      </td>
      <td className="px-3 py-3">
        {prev ? (
          <>
            <div className="mono text-primary whitespace-nowrap">{price(prev.price, prev.currency)}</div>
            <div className="text-[11px] text-muted">{prev.tender_reference}</div>
          </>
        ) : (
          <span className="text-xs text-muted">No history</span>
        )}
        {hist && hist.tender_reference !== prev?.tender_reference && (
          <div className="text-[11px] text-muted mt-1 whitespace-nowrap">
            All-time {price(hist.price, hist.currency)}
          </div>
        )}
      </td>
      <td className="px-3 py-3">
        <input className="input mono !px-2 !py-1 w-20" type="number" min="0" step="0.1" value={margin}
          placeholder={defaultMargin == null ? "—" : String(defaultMargin)}
          onChange={(e) => setMargin(e.target.value)} onBlur={saveMargin}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          title={r.margin_is_default ? "Using the tender's margin" : "This item's own margin (clear to use the tender's)"} />
      </td>
      <td className="px-3 py-3 whitespace-nowrap">
        <div className="mono text-primary font-medium">{price(r.bid_price, r.currency)}</div>
        {r.bid_price != null && <div className="text-[11px] text-muted">per {r.unit ?? "unit"}</div>}
      </td>
      <td className="px-3 py-3">
        {r.diff_vs_previous_pct != null ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <TrafficLight status={r.status} />
            <span className={cn("mono text-xs",
              r.status === "green" ? "text-success" : r.status === "amber" ? "text-warning" : "text-danger")}>
              {r.diff_vs_previous_pct > 0 ? "+" : ""}{r.diff_vs_previous_pct.toFixed(1)}%
            </span>
          </span>
        ) : (
          <span className="text-xs text-muted">—</span>
        )}
        {r.max_margin_to_beat != null && (
          r.max_margin_to_beat >= 0 ? (
            <button className="block text-[11px] text-accent hover:underline mt-1 whitespace-nowrap"
              title="Set this margin: the bid stays just below the previous tender's lowest"
              onClick={() => onUpdate({ margin_pct: r.max_margin_to_beat })}>
              Beats it up to {r.max_margin_to_beat.toFixed(1)}%
            </button>
          ) : (
            <div className="text-[11px] text-danger mt-1 whitespace-nowrap">
              Supplier is {Math.abs(r.max_margin_to_beat).toFixed(1)}% above it
            </div>
          )
        )}
      </td>
      <td className="px-3 py-3 text-right whitespace-nowrap">
        <div className="mono text-success">{lkr(r.commission_lkr)}</div>
        {r.commission_per_unit != null && (
          <div className="text-[11px] text-muted">{price(r.commission_per_unit, r.currency)} / {r.unit ?? "unit"}</div>
        )}
      </td>
      {bonds && <td className="px-3 py-3 text-right mono text-muted whitespace-nowrap">{lkr(r.bid_bond_lkr)}</td>}
    </tr>
  );
}

const CURRENCIES = ["USD", "EUR", "GBP", "INR", "CNY", "LKR"];

/** Automatic, one of the offers / quotes, or typed by hand. */
function SupplierPrice({ row: r, onUpdate }: { row: BidRow; onUpdate: (body: BidRowUpdate) => Promise<void> }) {
  const value = r.auto || r.source === null ? "auto" : r.source === "manual" ? "manual"
    : `${r.source}:${r.source === "portal" ? r.supplier_offer_id : r.trader_quote_id}`;
  const [manualPrice, setManualPrice] = useState(r.source === "manual" && r.supplier_price != null ? String(r.supplier_price) : "");
  const [manualName, setManualName] = useState(r.source === "manual" ? r.supplier_name ?? "" : "");

  function choose(v: string) {
    if (v === "auto") return onUpdate({ source: "auto" });
    if (v === "manual") return onUpdate({ source: "manual" });
    const [kind, oid] = v.split(":");
    return onUpdate(kind === "portal"
      ? { source: "portal", supplier_offer_id: oid }
      : { source: "workspace", trader_quote_id: oid });
  }

  return (
    <div className="space-y-1.5 w-64">
      <select className="input !py-1 text-xs" value={value} onChange={(e) => choose(e.target.value)}>
        <option value="auto">
          {r.auto && r.supplier_price != null ? `Automatic: ${r.supplier_name ?? "—"}` : "Automatic (none accepted yet)"}
        </option>
        {r.options.map((o) => (
          <option key={o.id} value={`${o.kind}:${o.id}`}>
            {o.supplier_name ?? "—"} · {price(o.price, o.currency)} · {o.label}
          </option>
        ))}
        <option value="manual">Enter by hand…</option>
      </select>
      {r.source === "manual" ? (
        <div className="space-y-1">
          <div className="flex gap-1">
            <input className="input mono !px-2 !py-1 text-xs" type="number" min="0" step="any" placeholder="Price"
              value={manualPrice} onChange={(e) => setManualPrice(e.target.value)}
              onBlur={() => {
                const v = manualPrice.trim() === "" ? null : Number(manualPrice);
                if (v !== r.supplier_price && (v === null || v > 0)) onUpdate({ supplier_price: v });
              }} />
            <select className="input !px-1 !py-1 text-xs w-20" value={r.currency ?? "USD"}
              onChange={(e) => onUpdate({ currency: e.target.value })}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <input className="input !px-2 !py-1 text-xs" placeholder="Supplier name (optional)" value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            onBlur={() => manualName.trim() !== (r.supplier_name ?? "") && onUpdate({ supplier_name: manualName })} />
        </div>
      ) : r.supplier_price != null ? (
        <div className="text-xs">
          <span className="mono text-primary">{price(r.supplier_price, r.currency)}</span>
          <span className="text-muted"> / {r.unit ?? "unit"}{r.source === "portal" ? " · portal offer" : " · workspace quote"}</span>
        </div>
      ) : (
        <div className="text-[11px] text-muted">No accepted offer yet.</div>
      )}
    </div>
  );
}
