/** My Bids: API client + types. */
import { request } from "./api";

export interface PriceOption {
  kind: "portal" | "workspace";
  id: string;
  supplier_name: string | null;
  price: number;
  currency: string;
  label: string;
}

export interface LowestRef {
  tender_reference: string | null;
  price: number | null;
  currency: string | null;
  price_lkr: number | null;
  local_agent_name: string | null;
}

export interface BidRow {
  tender_item_id: string;
  item_number: number | null;
  item_name: string;
  quantity: number | null;
  unit: string | null;
  source: "portal" | "workspace" | "manual" | null;
  auto: boolean;
  supplier_offer_id: string | null;
  trader_quote_id: string | null;
  supplier_name: string | null;
  supplier_price: number | null;
  currency: string | null;
  options: PriceOption[];
  previous_lowest: LowestRef | null;
  historical_lowest: LowestRef | null;
  margin_pct: number | null;
  margin_is_default: boolean;
  bid_price: number | null;
  diff_vs_previous_pct: number | null;
  status: "green" | "amber" | "red" | "no_history";
  /** Highest margin keeping the bid below the previous tender lowest (negative: can't). */
  max_margin_to_beat: number | null;
  commission_per_unit: number | null;
  commission_lkr: number | null;
  bid_bond_lkr: number | null;
  bidding: boolean;
  notes: string | null;
}

export interface BidTotals {
  items: number;
  priced: number;
  bidding: number;
  commission_lkr: number;
  bid_bond_lkr: number;
  missing_rates: string[];
}

export interface BidTenderSummary {
  tender_id: string;
  reference: string;
  title: string | null;
  status: string | null;
  tender_type: "spmc" | "private"; // private tenders have no bid bonds
  closing_date: string | null;
  default_margin_pct: number | null;
  totals: BidTotals;
}

export interface BidSheet extends BidTenderSummary {
  rates: { currency: string; rate: number; rate_date: string }[];
  rows: BidRow[];
}

export interface BidRowUpdate {
  source?: "auto" | "portal" | "workspace" | "manual";
  supplier_offer_id?: string;
  trader_quote_id?: string;
  supplier_price?: number | null;
  currency?: string;
  supplier_name?: string | null;
  margin_pct?: number | null; // null = the tender's default
  notes?: string | null;
  bidding?: boolean;
}

const patch = (body: unknown) => ({ method: "PATCH", body: JSON.stringify(body) });

export const bidsApi = {
  list: () => request<BidTenderSummary[]>("/api/bids"),
  sheet: (tenderId: string) => request<BidSheet>(`/api/bids/${tenderId}`),
  updateDefaults: (
    tenderId: string,
    body: { default_margin_pct?: number | null; apply_to_all?: boolean; bid_on_priced?: boolean }
  ) => request<BidSheet>(`/api/bids/${tenderId}`, patch(body)),
  updateItem: (tenderId: string, itemId: string, body: BidRowUpdate) =>
    request<BidSheet>(`/api/bids/${tenderId}/items/${itemId}`, patch(body)),
};

/** "LKR 2,638,560" (whole rupees). */
export function lkr(v: number | null | undefined): string {
  return v == null ? "—" : `LKR ${Math.round(v).toLocaleString("en-US")}`;
}

/** "USD 43.20" */
export function price(v: number | null | undefined, currency: string | null | undefined): string {
  return v == null
    ? "—"
    : `${currency ?? ""} ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();
}
