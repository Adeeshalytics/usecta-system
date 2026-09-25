"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { api } from "./api";

export type Ccy = "USD" | "LKR";

interface CurrencyCtx {
  ccy: Ccy;
  setCcy: (c: Ccy) => void;
  rate: number; // USD -> LKR, today's
  /** Format a CURRENT LKR value (e.g. a new offer) in the display currency,
   *  converting at today's rate. Never use for historical prices: use hist(). */
  money: (lkr: number | string | null | undefined) => string;
  /** Format a recorded price: its USD value (as quoted) or its LKR value. The
   *  USD is never recomputed from LKR at today's rate. */
  hist: (usd: number | null | undefined, lkr: number | null | undefined) => string;
  /** Convert an LKR value to the active currency's numeric value (for charts). */
  toDisplay: (lkr: number | null | undefined) => number | null;
}

const Ctx = createContext<CurrencyCtx>({
  ccy: "USD",
  setCcy: () => {},
  rate: 305,
  money: () => "—",
  hist: () => "—",
  toDisplay: () => null,
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [ccy, setCcyState] = useState<Ccy>("USD");
  const [rate, setRate] = useState(305);

  useEffect(() => {
    const saved =
      typeof window !== "undefined"
        ? (localStorage.getItem("spmc_ccy") as Ccy | null)
        : null;
    if (saved === "USD" || saved === "LKR") setCcyState(saved);
    api
      .latestRates()
      .then((rows) => {
        const u = rows.find(
          (r) => r.from_currency === "USD" && r.to_currency === "LKR"
        );
        if (u) setRate(parseFloat(String(u.rate)));
      })
      .catch(() => {});
  }, []);

  function setCcy(c: Ccy) {
    setCcyState(c);
    if (typeof window !== "undefined") localStorage.setItem("spmc_ccy", c);
  }

  function toDisplay(lkr: number | null | undefined): number | null {
    if (lkr == null) return null;
    return ccy === "USD" ? lkr / rate : lkr;
  }

  function money(lkr: number | string | null | undefined): string {
    if (lkr == null || lkr === "") return "—";
    const n = typeof lkr === "string" ? parseFloat(lkr) : lkr;
    if (isNaN(n)) return "—";
    const v = ccy === "USD" ? n / rate : n;
    const s = v.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return ccy === "USD" ? `$${s}` : `Rs ${s}`;
  }

  function hist(usd: number | null | undefined, lkr: number | null | undefined): string {
    const v = ccy === "USD" ? usd : lkr;
    if (v == null || isNaN(v)) return "—";
    const s = v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return ccy === "USD" ? `$${s}` : `Rs ${s}`;
  }

  return (
    <Ctx.Provider value={{ ccy, setCcy, rate, money, hist, toDisplay }}>
      {children}
    </Ctx.Provider>
  );
}

export const useCurrency = () => useContext(Ctx);
