import { request } from "./api";

export type Shipment = {
  id: string;
  date: string;
  product: string;
  hs_code: string | null;
  hs_description: string | null;
  buyer: string | null;
  supplier: string | null;
  origin: string | null;
  quantity: string | null;
  unit: string | null;
  rate_usd: string | null;
  std_quantity: string | null;
  std_unit: string | null;
  std_rate_usd: string | null;
  value_usd: string | null;
  fob_lkr: string | null;
  cif_lkr?: string | null;
  value_basis?: "CIF";
  value_fc: string | null;
  currency: string | null;
  net_weight: string | null;
  gross_weight: string | null;
  buyer_address: string | null;
  supplier_address: string | null;
  mode: string | null;
  vessel: string | null;
  sources: { filename: string; row: number }[];
};

export type ImportSummary = {
  filename: string;
  valid_rows: number;
  overlap: number;
  identical_rows: number;
  already_imported: boolean;
  issue_count: number;
  issues: string[];
};

function upload<T>(action: "preview" | "publish", files: File[]) {
  const body = new FormData();
  files.forEach((file) => body.append("files", file));
  return request<T>(`/api/trade-insights/${action}`, { method: "POST", body });
}

export const tradeApi = {
  shipments: (signal?: AbortSignal) => request<Shipment[]>("/api/trade-insights", { signal }),
  preview: (files: File[]) => upload<ImportSummary[]>("preview", files),
  publish: (files: File[]) => upload<{ published: number }>("publish", files),
};
