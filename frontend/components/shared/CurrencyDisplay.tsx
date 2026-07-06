"use client";

import { useCurrency } from "@/lib/currency";
import { formatMoney } from "@/lib/utils";

/** Shows a price in the active display currency with the other beneath. */
export default function CurrencyDisplay({
  lkr,
  original,
  currency,
  className = "",
}: {
  lkr: number | null | undefined;
  original?: number | null;
  currency?: string | null;
  className?: string;
}) {
  const { money, ccy } = useCurrency();
  return (
    <div className={className}>
      <div className="mono text-primary">{money(lkr)}</div>
      {ccy === "USD"
        ? lkr != null && (
            <div className="mono text-[11px] text-muted">
              {formatMoney(lkr, "LKR")}
            </div>
          )
        : original != null &&
          currency &&
          currency !== "LKR" && (
            <div className="mono text-[11px] text-muted">
              {formatMoney(original, currency)}
            </div>
          )}
    </div>
  );
}
