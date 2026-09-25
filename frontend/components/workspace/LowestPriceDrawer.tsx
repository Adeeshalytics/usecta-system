"use client";

import { X } from "lucide-react";
import Link from "next/link";
import type { ItemComparison } from "@/lib/types";
import { formatMoney } from "@/lib/utils";
import { useCurrency } from "@/lib/currency";

const OUTCOME_STYLE: Record<string, string> = {
  won: "bg-success/15 text-success",
  awarded: "bg-success/15 text-success",
  lost: "bg-warning/15 text-warning",
};

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-border">
      <span className="text-[11px] uppercase tracking-wide text-muted">
        {label}
      </span>
      <span className="text-sm text-primary text-right">{value ?? "—"}</span>
    </div>
  );
}

export default function LowestPriceDrawer({
  item,
  onClose,
}: {
  item: ItemComparison | null;
  onClose: () => void;
}) {
  const { money, hist, ccy } = useCurrency();
  if (!item) return null;
  const d = item.lowest_price_detail;
  const outcome = d?.outcome ?? null;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/40 z-40"
        onClick={onClose}
        aria-hidden
      />
      <aside className="fixed right-0 top-0 h-screen w-[420px] max-w-full bg-surface border-l border-border z-50 overflow-y-auto">
        <div className="flex items-start justify-between p-5 border-b border-border">
          <div>
            <div className="text-sm font-medium text-primary">
              {item.item_name}
            </div>
            <div className="text-[11px] uppercase tracking-wide text-muted mt-0.5">
              Historical Lowest Price
            </div>
          </div>
          <button onClick={onClose} className="text-muted hover:text-primary">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div>
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-semibold text-success mono">
                {hist(item.historical_lowest_usd, item.historical_lowest)}
              </span>
              <span className="mono text-sm text-muted">
                {ccy === "USD"
                  ? formatMoney(item.historical_lowest, "LKR")
                  : d?.price_original != null && d.currency
                  ? formatMoney(d.price_original, d.currency)
                  : ""}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Lowest" value={hist(item.historical_lowest_usd, item.historical_lowest)} />
              <Stat label="Average" value={hist(item.historical_average_usd, item.historical_average)} />
              <Stat label="Highest" value={hist(item.historical_highest_usd, item.historical_highest)} />
            </div>
          </div>

          {d && (
            <div>
              <Row label="Tender" value={d.tender_reference} />
              <Row
                label="Local Agent"
                value={
                  d.local_agent_name ? (
                    <span className="text-accent">{d.local_agent_name}</span>
                  ) : null
                }
              />
              <Row label="Supplier" value={d.trader_name} />
              <Row label="Manufacturer" value={d.manufacturer_name} />
              <Row
                label="Quantity"
                value={
                  d.quantity != null ? `${d.quantity} ${d.unit ?? ""}`.trim() : null
                }
              />
              <Row
                label="Unit Price"
                value={
                  d.price_original != null
                    ? `${formatMoney(d.price_original, d.currency ?? "")}${
                        d.unit ? ` / ${d.unit}` : ""
                      }`
                    : null
                }
              />
              <Row
                label="Outcome"
                value={
                  outcome ? (
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] capitalize ${
                        OUTCOME_STYLE[outcome] ?? "bg-muted/15 text-muted"
                      }`}
                    >
                      {outcome}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[11px] bg-muted/15 text-muted">
                      unknown
                    </span>
                  )
                }
              />
            </div>
          )}

          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted mb-2">
              {item.historical_records} record
              {item.historical_records === 1 ? "" : "s"} for this item
            </div>
            {item.item_id && (
              <Link
                href={`/items/${item.item_id}`}
                className="text-xs text-accent hover:underline"
              >
                View full price history →
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-2">
      <div className="text-[10px] uppercase tracking-wide text-muted">{label}</div>
      <div className="mono text-xs text-primary mt-0.5">{value}</div>
    </div>
  );
}
