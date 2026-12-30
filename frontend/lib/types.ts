export interface User {
  id: string;
  name: string;
  email: string;
  role: "admin" | "analyst" | "viewer";
  notification_prefs: Record<string, unknown>;
}

export interface Tender {
  id: string;
  reference: string;
  authority: string; // SPMC, or the client of a private tender
  tender_type: "spmc" | "private"; // internal only
  title: string | null;
  closing_date: string | null;
  pre_bid_date: string | null;
  submission_address: string | null;
  status: string;
  published_to_portal?: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BidBond {
  id: string;
  tender_id: string;
  bank_name: string | null;
  amount: string | null;
  currency: string;
  issue_date: string | null;
  expiry_date: string | null;
  status: string;
  notes: string | null;
}

export interface BidSecurityItem {
  id: string;
  item_number: number | null;
  name: string;
  amount: number | null; // LKR
  selected: boolean;
}

export interface BidSecurity {
  items: BidSecurityItem[];
  selected_total: number;
}

export interface TenderDetail extends Tender {
  bid_bonds: BidBond[];
}

export interface Item {
  id: string;
  canonical_name: string;
  standard: string | null;
  category: string | null;
  unit_of_measure: string | null;
  cas_number: string | null;
  description: string | null;
  created_at: string;
}

export interface ItemAlias {
  id: string;
  item_id: string;
  alias: string;
  source: string | null;
}

export interface ItemDetail extends Item {
  aliases: ItemAlias[];
}

export interface FuzzyMatch {
  item_id: string;
  canonical_name: string;
  confidence: number;
  matched_on: string;
  matched_name: string;
}

export interface Trader {
  id: string;
  company_name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  country: string | null;
  product_categories: string[] | null;
  notes: string | null;
  response_rate: string | null;
  doc_punctuality_rate: string | null;
  price_competitiveness_rate: string | null;
  reliability_score: string | null;
  created_at: string;
}

export interface ExchangeRate {
  id: string;
  from_currency: string;
  to_currency: string;
  rate: string;
  rate_date: string;
  source: string | null; // "manual" or the website it was fetched from
  created_at: string;
}

export interface ParseResponse {
  headers: string[];
  detected_mapping: Record<string, string>;
  row_count: number;
  preview: Record<string, unknown>[];
  rows: Record<string, unknown>[];
}

export interface ImportResponse {
  imported: number;
  skipped_duplicates: number;
  items_created: number;
  items_matched: number;
  unmatched_rows: number;
}

export interface PriceHistoryRow {
  id: string;
  tender_id: string | null;
  tender_reference: string | null;
  closing_date: string | null;
  raw_item_name: string | null;
  unit_price: number | null;
  tt_unit_price: number | null;
  currency: string | null;
  unit_price_lkr: number | null;
  unit_price_usd: number | null; // as quoted when in USD (never LKR / today's rate)
  quantity: number | null;
  unit: string | null;
  standard: string | null;
  local_agent_id: string | null;
  local_agent: string | null;
  trader_id: string | null;
  trader: string | null;
  manufacturer: string | null;
  is_lowest_in_tender: boolean;
}

export interface LowestPriceDetail {
  id: string;
  tender_id: string | null;
  tender_reference: string | null;
  price_original: number | null;
  currency: string | null;
  price_lkr: number | null;
  quantity: number | null;
  unit: string | null;
  local_agent_name: string | null;
  trader_name: string | null;
  manufacturer_name: string | null;
  notes: string | null;
  outcome: string | null;
}

export interface TenderItem {
  id: string;
  tender_id: string;
  item_id: string | null;
  raw_item_name: string | null;
  item_number: number | null;
  quantity: string | null;
  unit: string | null;
  standard: string | null;
  status: string;
  notes: string | null;
}

export interface QuoteComparison {
  id: string;
  trader_id: string | null;
  trader_name: string | null;
  unit_price: number;
  currency: string;
  unit_price_lkr: number | null;
  unit_price_usd: number | null;
  selected: boolean;
  status: "green" | "amber" | "red" | "no_history"; // trader price vs historical lowest, in USD
  diff_pct: number | null;
  notes: string | null;
}

/** Lowest bid in the most recent earlier SPMC tender for an item. */
export interface PreviousTenderLowest {
  tender_reference: string;
  price_original: number | null;
  currency: string | null;
  price_lkr: number;
  price_usd: number | null;
  local_agent_name: string | null;
}

export interface ItemComparison {
  tender_item_id: string;
  item_id: string | null;
  item_name: string;
  item_number: number | null;
  quantity: number | null;
  unit: string | null;
  standard: string | null;
  status: string;
  historical_lowest: number | null; // LKR
  historical_average: number | null;
  historical_highest: number | null;
  historical_lowest_usd: number | null; // as quoted (never LKR / today's rate)
  historical_average_usd: number | null;
  historical_highest_usd: number | null;
  historical_records: number;
  lowest_price_detail: LowestPriceDetail | null;
  previous_tender_lowest: PreviousTenderLowest | null;
  notes: string | null;
  quotes: QuoteComparison[];
}

/** One row of an item list file, as it will be imported. */
export interface ImportRow {
  row: number;
  item_number: number;
  item: string;
  quantity: number | null;
  unit: string | null;
  specification: string | null;
  tender_sample: string | null;
  bid_bond: number | null; // LKR
  matched_item: string | null; // Item Master entry used for price history
  action: "add" | "update";
  warnings: string[];
}

export interface ImportPreview {
  columns: Record<string, string>; // field -> heading found in the file
  ignored_columns: string[];
  rows: ImportRow[];
  adds: number;
  updates: number;
  with_bid_bond: number;
  with_sample: number;
  warnings: number;
  uses_bid_bonds: boolean; // false for private tenders
}

export interface ComparisonResponse {
  tender_id: string;
  tender_reference: string;
  items: ItemComparison[];
  summary: {
    total: number;
    ready: number;
    pending_quotes: number;
    flagged: number;
  };
}

export interface Manufacturer {
  id: string;
  name: string;
  country: string | null;
  gmp_status: string | null;
  gmp_expiry: string | null;
  ndqal_registered: boolean;
  ndqal_expiry: string | null;
  product_categories: string[] | null;
  website: string | null;
  notes: string | null;
  created_at: string;
}

export type CompanyType = "trader" | "manufacturer" | "agent";

export interface CompanyRow {
  id: string;
  type: CompanyType;
  name: string;
  country: string | null;
  bid_count: number;
  lowest_count: number;
}

export interface CompanyRef {
  id: string;
  name: string;
}

export interface AssociatedCompany extends CompanyRef {
  count: number;
}

export interface CompanyHistoryRow {
  source: "tender_bid" | "quote";
  tender_id: string | null;
  tender_reference: string | null;
  item_id: string | null;
  item_name: string;
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  tt_unit_price: number | null;
  currency: string | null;
  unit_price_lkr: number | null;
  unit_price_usd: number | null;
  is_lowest_in_tender: boolean;
  tender_lowest_lkr: number | null;
  tender_lowest_usd: number | null;
  diff_pct: number | null;
  local_agent: CompanyRef | null;
  manufacturer: CompanyRef | null;
  trader: CompanyRef | null;
  usecta_price_lkr: number | null;
  usecta_price_usd: number | null;
  selected: boolean;
}

export interface CompanyDetail {
  id: string;
  type: CompanyType;
  name: string;
  country: string | null;
  notes: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  gmp_status: string | null;
  gmp_expiry: string | null;
  ndqal_registered: boolean | null;
  ndqal_expiry: string | null;
  website: string | null;
  bid_count: number;
  lowest_count: number;
  tender_count: number;
  local_agents: AssociatedCompany[];
  manufacturers: AssociatedCompany[];
  traders: AssociatedCompany[];
  history: CompanyHistoryRow[];
}

export interface ItemDocument {
  id: string;
  tender_item_id: string;
  trader_id: string | null;
  document_type: string;
  status: string;
  requested_at: string | null;
  received_at: string | null;
  expiry_date: string | null;
  file_path: string | null;
  notes: string | null;
}

export interface DocumentGrid {
  document_types: string[];
  items: { tender_item_id: string; item_name: string; item_number: number | null }[];
  documents: ItemDocument[];
  progress: { complete: number; total: number };
}

export interface DeadlineEvent {
  type: "closing" | "pre_bid" | "bid_bond_expiry";
  date: string;
  tender_id: string | null;
  tender_reference: string | null;
  label: string;
}

export interface AppNotification {
  id: string;
  type: string | null;
  title: string | null;
  message: string | null;
  related_tender_id: string | null;
  link: string | null; // page to open, e.g. a supplier offer
  read: boolean;
  created_at: string;
}

export interface NotificationPrefs {
  deadline: boolean;
  bid_bond_expiry: boolean;
  doc_expiry: boolean;
  quote_missing: boolean;
  supplier_portal: boolean;
  buyer_request: boolean;
}

export interface SubmissionItem {
  id: string;
  tender_item_id: string | null;
  item_name: string | null;
  trader_id: string | null;
  trader_name: string | null;
  final_bid_price_lkr: string | null;
  outcome: string | null;
  awarded_price_lkr: string | null;
  awarded_agent_id: string | null;
  notes: string | null;
}

export interface Submission {
  id: string;
  tender_id: string;
  submitted_by: string | null;
  submitted_at: string | null;
  notes: string | null;
  items: SubmissionItem[];
}

export interface OutcomeSummary {
  total: number;
  won: number;
  lost: number;
  no_award: number;
  partial: number;
  pending: number;
}

export interface CompetitorMatrix {
  agents: { id: string; name: string }[];
  categories: string[];
  data: {
    agent_id: string;
    agent_name: string;
    category: string;
    bids: number;
    lowest: number;
  }[];
}

export interface AnalyticsOverview {
  items_tracked: number;
  historical_records: number;
  active_tenders: number;
  local_agents: number;
  workspace_items: number;
}

export interface PriceTrendPrice {
  local_agent: string | null;
  manufacturer?: string | null;
  trader?: string | null;
  display_name?: string | null;
  price: number | null; // as quoted, in `currency`
  currency: string | null;
  price_usd: number; // as quoted when in USD (never LKR / today's rate)
  price_lkr: number | null;
}

export interface PriceTrendPoint {
  tender: string;
  lowest_lkr: number | null;
  lowest_usd: number;
  prices: PriceTrendPrice[]; // every price recorded in that tender, lowest first
}

export interface PriceTrendItem {
  item_id: string;
  item_name: string;
  points: PriceTrendPoint[];
  change_pct: number | null; // null when priced in only one tender
}

export interface PriceTrends {
  tenders: string[];
  items: PriceTrendItem[];
  usd_rate: number | null;
}
