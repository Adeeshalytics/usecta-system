/** Buyer portal API client + types (buyer side and USECTA staff side). Prices are USD per unit. */
import { downloadFile, openFile, request, setTokens } from "./api";
import type { PortalNotification } from "./portal";

export const DOC_TYPES: { key: string; label: string }[] = [
  { key: "COA", label: "Certificate of Analysis (COA)" },
  { key: "MSDS", label: "Material Safety Data Sheet (MSDS)" },
  { key: "SPEC", label: "Specification sheet" },
  { key: "GMP", label: "GMP certificate" },
  { key: "DMF", label: "Drug Master File (DMF)" },
  { key: "COO", label: "Certificate of Origin" },
  { key: "OTHER", label: "Other" },
];

export const PAYMENT_TERMS: { key: string; label: string }[] = [
  { key: "LC_SIGHT", label: "L/C at sight" },
  { key: "TT_ADVANCE", label: "TT in advance" },
  { key: "TT_30", label: "TT 30 days" },
  { key: "TT_60", label: "TT 60 days" },
  { key: "CAD", label: "CAD (cash against documents)" },
  { key: "OTHER", label: "Other" },
];

export const UNITS = ["kg", "g", "L", "units"];

export type RequestStatus = "new" | "quoted" | "accepted" | "closed";

export const STATUS_LABEL: Record<RequestStatus, string> = {
  new: "Waiting for USECTA's quote",
  quoted: "Quote received",
  accepted: "Accepted",
  closed: "Closed",
};

export interface BuyerProfile {
  id: string;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
}

export interface BuyerMe {
  user_id: string;
  name: string;
  email: string;
  buyer: BuyerProfile;
}

export interface BuyerFile {
  id: string;
  kind: "spec" | "document";
  doc_type: string | null;
  doc_label: string | null;
  request_item_id: string | null;
  original_name: string | null;
  content_type: string | null;
  size_bytes: number | null;
  uploaded_at: string;
}

export interface RequestItem {
  id: string;
  line_no: number;
  item_name: string;
  quantity: number | null;
  unit: string | null;
  target_price: number | null;
  specification: string | null;
  our_price: number | null;
  lead_time: string | null;
  quote_note: string | null;
}

export interface RequestSummary {
  id: string;
  reference: string;
  status: RequestStatus;
  item_count: number;
  items_preview: string;
  created_at: string;
  quoted_at: string | null;
}

export interface RequestDetail extends RequestSummary {
  payment_terms: string | null;
  payment_terms_label: string | null;
  documents_required: string[];
  documents_labels: string[];
  documents_other: string | null;
  notes: string | null;
  items: RequestItem[];
  spec_files: BuyerFile[];
  documents: BuyerFile[];
  quote_valid_until: string | null;
  quote_notes: string | null;
  accepted_at: string | null;
}

export interface NewRequestItem {
  item_name: string;
  quantity: number;
  unit: string;
  target_price: number | null;
  specification: string | null;
}

export interface NewRequest {
  items: NewRequestItem[];
  payment_terms: string | null;
  payment_terms_other: string | null;
  documents_required: string[];
  documents_other: string | null;
  notes: string | null;
}

export interface ParsedList {
  items: { item_name: string; quantity: number | null; unit: string | null; target_price: number | null; specification: string | null }[];
  columns: Record<string, string>;
  warnings: string[];
}

// staff side
export interface Sourcing {
  tender_item_id: string;
  offers: number;
  supplier_name: string | null;
  supplier_price: number | null;
  margin_pct: number | null;
  bid_price: number | null; // supplier price + USECTA's margin (My Bids)
  currency: string | null;
}

export interface PriceReference {
  matched_item: string | null;
  historical_lowest_usd: number | null;
  historical_lowest_tender: string | null;
  latest_tender_lowest_usd: number | null;
  latest_tender: string | null;
}

export interface StaffItem extends RequestItem {
  reference: PriceReference;
  sourcing: Sourcing | null;
}

export interface StaffRequestRow extends RequestSummary {
  buyer_id: string;
  buyer_name: string;
  contact_person: string | null;
}

export interface StaffRequestDetail extends RequestDetail {
  buyer: BuyerProfile;
  buyer_status: "active" | "blocked";
  items: StaffItem[];
  closed_at: string | null;
  tender_id: string | null; // private tender made with "Source from suppliers"
  tender_reference: string | null;
  tender_published: boolean;
}

const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body) });

export const buyerApi = {
  async register(body: { company_name: string; contact_person: string; email: string; password: string; phone?: string }) {
    const t = await request<{ access_token: string; refresh_token: string }>("/api/buyer/auth/register", json(body));
    setTokens(t.access_token, t.refresh_token);
  },
  forgotPassword: (email: string) => request<{ status: string }>("/api/buyer/auth/forgot-password", json({ email })),
  resetPassword: (token: string, password: string) =>
    request<{ status: string }>("/api/buyer/auth/reset-password", json({ token, password })),
  me: () => request<BuyerMe>("/api/buyer/me"),
  requests: () => request<RequestSummary[]>("/api/buyer/requests"),
  request: (id: string) => request<RequestDetail>(`/api/buyer/requests/${id}`),
  create: (body: NewRequest) => request<RequestDetail>("/api/buyer/requests", json(body)),
  /** Read an item list (Excel, CSV, Word, PDF) into request lines; nothing is saved. */
  parseItems: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<ParsedList>("/api/buyer/parse-items", { method: "POST", body: fd });
  },
  uploadSpec: (id: string, file: File, itemId?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    if (itemId) fd.append("request_item_id", itemId);
    return request<RequestDetail>(`/api/buyer/requests/${id}/files`, { method: "POST", body: fd });
  },
  deleteSpec: (id: string, fileId: string) =>
    request<RequestDetail>(`/api/buyer/requests/${id}/files/${fileId}`, { method: "DELETE" }),
  openFile: (fileId: string) => openFile(`/api/buyer/files/${fileId}`),
  downloadAll: (id: string, filename: string) => downloadFile(`/api/buyer/requests/${id}/documents.zip`, filename),
  accept: (id: string) => request<RequestDetail>(`/api/buyer/requests/${id}/accept`, { method: "POST" }),
  remove: (id: string) => request<void>(`/api/buyer/requests/${id}`, { method: "DELETE" }),
  notifications: () => request<PortalNotification[]>("/api/buyer/notifications"),
  markNotificationRead: (id: string) =>
    request<PortalNotification>(`/api/buyer/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () => request<{ status: string }>("/api/buyer/notifications/read-all", { method: "POST" }),
};

export const buyerAdmin = {
  summary: () => request<{ counts: Record<string, number> }>("/api/buyer-admin/summary"),
  requests: (status?: string) =>
    request<StaffRequestRow[]>(`/api/buyer-admin/requests${status ? `?status=${status}` : ""}`),
  request: (id: string) => request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}`),
  saveQuote: (
    id: string,
    body: {
      items: { id: string; our_price: number | null; lead_time: string | null; quote_note: string | null }[];
      quote_valid_until: string | null;
      quote_notes: string | null;
    }
  ) => request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}/quote`, json(body, "PATCH")),
  uploadDocument: (id: string, docType: string, file: File) => {
    const fd = new FormData();
    fd.append("doc_type", docType);
    fd.append("file", file);
    return request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}/documents`, { method: "POST", body: fd });
  },
  deleteDocument: (fileId: string) =>
    request<StaffRequestDetail>(`/api/buyer-admin/files/${fileId}`, { method: "DELETE" }),
  openFile: (fileId: string) => openFile(`/api/buyer-admin/files/${fileId}`),
  send: (id: string) => request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}/send`, { method: "POST" }),
  sourceFromSuppliers: (id: string) =>
    request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}/source`, { method: "POST" }),
  remove: (id: string) => request<void>(`/api/buyer-admin/requests/${id}`, { method: "DELETE" }),
  close: (id: string) => request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}/close`, { method: "POST" }),
  reopen: (id: string) => request<StaffRequestDetail>(`/api/buyer-admin/requests/${id}/reopen`, { method: "POST" }),
  setBuyerStatus: (buyerId: string, status: "active" | "blocked") =>
    request<{ id: string; status: string }>(`/api/buyer-admin/buyers/${buyerId}`, json({ status }, "PATCH")),
};

/** "USD 82.50" */
export function usd(v: number | null | undefined): string {
  return v == null ? "—" : `USD ${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
