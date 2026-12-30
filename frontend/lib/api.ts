import type {
  AnalyticsOverview,
  AppNotification,
  BidBond,
  BidSecurity,
  CompanyDetail,
  CompanyRow,
  CompanyType,
  CompetitorMatrix,
  ComparisonResponse,
  ImportPreview,
  DeadlineEvent,
  DocumentGrid,
  ExchangeRate,
  ImportResponse,
  Item,
  ItemAlias,
  ItemDetail,
  ItemDocument,
  Manufacturer,
  NotificationPrefs,
  OutcomeSummary,
  ParseResponse,
  PriceHistoryRow,
  PriceTrends,
  Submission,
  SubmissionItem,
  Tender,
  TenderDetail,
  TenderItem,
  Trader,
  User,
} from "./types";
import { forget } from "./cache";

// Empty in production (the API is served from the same domain under /api).
export const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const TOKEN_KEY = "spmc_access_token";
const REFRESH_KEY = "spmc_refresh_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem(TOKEN_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
  forget(); // another person may be signing in
}

export function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  forget();
}

/** Role claim from the access token (admin/analyst/viewer/supplier), for
 *  routing only. The API enforces access on every request regardless. */
export function getTokenRole(): string | null {
  const token = getToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
    );
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

export const STAFF_ROLES = ["admin", "analyst", "viewer"];

export async function fetchBlob(path: string): Promise<Blob> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ""}` },
  });
  if (!res.ok) throw new ApiError(res.status, "Download failed");
  return res.blob();
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE}${path}`, { ...options, headers });

  // A late answer to a request made before a password change must not sign out
  // the new sign-in, so only the sign-in that was refused is cleared.
  if (res.status === 401 && typeof window !== "undefined" && token === getToken()) {
    clearTokens();
    // Supplier-portal pages have their own sign-in page.
    const path = window.location.pathname;
    const login = path === "/supplier" || path.startsWith("/supplier/")
      ? "/supplier/login"
      : path === "/buyer" || path.startsWith("/buyer/")
      ? "/buyer/login"
      : "/login";
    if (!window.location.pathname.startsWith(login)) {
      window.location.href = login;
    }
  }

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      // FastAPI validation errors are a list of {loc, msg}; show them readably.
      if (Array.isArray(body.detail)) {
        detail = body.detail
          .map((e: { loc?: string[]; msg?: string }) =>
            [e.loc?.[e.loc.length - 1]?.replace(/_/g, " "), e.msg]
              .filter(Boolean)
              .join(": ")
          )
          .join("; ");
      } else {
        detail = body.detail || detail;
      }
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  // ---- auth ----
  async login(email: string, password: string) {
    const form = new URLSearchParams();
    form.set("username", email);
    form.set("password", password);
    const res = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(res.status, body.detail || "Login failed");
    }
    const data = (await res.json()) as {
      access_token: string;
      refresh_token: string;
    };
    setTokens(data.access_token, data.refresh_token);
    return data;
  },
  me: () => request<User>("/api/auth/me"),
  async changePassword(current: string, next: string) {
    const t = await request<{ access_token: string; refresh_token: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password: current, new_password: next }),
    });
    setTokens(t.access_token, t.refresh_token);
  },

  // ---- tenders ----
  listTenders: (status?: string) =>
    request<Tender[]>(`/api/tenders${status ? `?status=${status}` : ""}`),
  getTender: (id: string) => request<TenderDetail>(`/api/tenders/${id}`),
  createTender: (body: Partial<Tender>) =>
    request<Tender>("/api/tenders", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getBidSecurity: (tenderId: string) =>
    request<BidSecurity>(`/api/tenders/${tenderId}/bid-security`),
  updateBidSecurity: (
    tenderId: string,
    itemId: string,
    body: { selected?: boolean; amount?: number | null }
  ) =>
    request<BidSecurity>(`/api/tenders/${tenderId}/bid-security/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateTender: (id: string, body: Partial<Tender>) =>
    request<Tender>(`/api/tenders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  /** Permanent (admins only); `confirm` must be the tender reference. */
  deleteTender: (id: string, confirm: string) =>
    request<void>(`/api/tenders/${id}?confirm=${encodeURIComponent(confirm)}`, { method: "DELETE" }),
  tenderDeleteSummary: (id: string) => request<Record<string, number>>(`/api/tenders/${id}/delete-summary`),
  addBidBond: (tenderId: string, body: Partial<BidBond>) =>
    request<BidBond>(`/api/tenders/${tenderId}/bid-bonds`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ---- items ----
  listItems: (params?: { q?: string; category?: string; standard?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.category) qs.set("category", params.category);
    if (params?.standard) qs.set("standard", params.standard);
    const s = qs.toString();
    return request<Item[]>(`/api/items${s ? `?${s}` : ""}`);
  },
  getItem: (id: string) => request<ItemDetail>(`/api/items/${id}`),
  createItem: (body: Partial<Item>) =>
    request<Item>("/api/items", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateItem: (id: string, body: Partial<Item>) =>
    request<Item>(`/api/items/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteItem: (id: string) =>
    request<void>(`/api/items/${id}`, { method: "DELETE" }),
  addAlias: (itemId: string, alias: string, source?: string) =>
    request<ItemAlias>(`/api/items/${itemId}/aliases`, {
      method: "POST",
      body: JSON.stringify({ alias, source }),
    }),
  deleteAlias: (itemId: string, aliasId: string) =>
    request<void>(`/api/items/${itemId}/aliases/${aliasId}`, {
      method: "DELETE",
    }),
  priceHistory: (itemId: string) =>
    request<PriceHistoryRow[]>(`/api/items/${itemId}/price-history`),

  // ---- traders ----
  listTraders: (q?: string) =>
    request<Trader[]>(`/api/traders${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  createTrader: (body: Partial<Trader>) =>
    request<Trader>("/api/traders", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ---- manufacturers ----
  listManufacturers: (params?: { q?: string; gmp_status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set("q", params.q);
    if (params?.gmp_status) qs.set("gmp_status", params.gmp_status);
    const s = qs.toString();
    return request<Manufacturer[]>(`/api/manufacturers${s ? `?${s}` : ""}`);
  },
  createManufacturer: (body: Partial<Manufacturer>) =>
    request<Manufacturer>("/api/manufacturers", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateManufacturer: (id: string, body: Partial<Manufacturer>) =>
    request<Manufacturer>(`/api/manufacturers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // ---- companies (traders / manufacturers / local agents) ----
  listCompanies: (params?: { type?: CompanyType; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.type) qs.set("type", params.type);
    if (params?.q) qs.set("q", params.q);
    const s = qs.toString();
    return request<CompanyRow[]>(`/api/companies${s ? `?${s}` : ""}`);
  },
  getCompany: (type: CompanyType, id: string) =>
    request<CompanyDetail>(`/api/companies/${type}/${id}`),

  // ---- documents ----
  documentGrid: (tenderId: string) =>
    request<DocumentGrid>(`/api/tenders/${tenderId}/documents`),
  upsertDocument: (body: {
    tender_item_id: string;
    document_type: string;
    status?: string;
    expiry_date?: string | null;
    trader_id?: string | null;
    notes?: string | null;
  }) =>
    request<ItemDocument>("/api/documents/upsert", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  bulkDocStatus: (
    tenderId: string,
    body: { document_type: string; status: string; tender_item_ids?: string[] }
  ) =>
    request<ItemDocument[]>(`/api/tenders/${tenderId}/documents/bulk`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  uploadDocFile: (docId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<ItemDocument>(`/api/documents/${docId}/upload`, {
      method: "POST",
      body: fd,
    });
  },

  // ---- calendar ----
  deadlines: () => request<DeadlineEvent[]>("/api/calendar/deadlines"),

  // ---- exchange rates ----
  listRates: () => request<ExchangeRate[]>("/api/exchange-rates"),
  latestRates: () => request<ExchangeRate[]>("/api/exchange-rates/latest"),
  addRate: (body: {
    from_currency: string;
    to_currency?: string;
    rate: number;
    rate_date: string;
  }) =>
    request<ExchangeRate>("/api/exchange-rates", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  refreshRates: () =>
    request<{ source: string; rate_date: string; added: number }>(
      "/api/exchange-rates/refresh",
      { method: "POST" }
    ),

  // ---- historical upload ----
  parseHistorical: (tenderId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<ParseResponse>(`/api/tenders/${tenderId}/historical/parse`, {
      method: "POST",
      body: fd,
    });
  },
  importHistorical: (
    tenderId: string,
    body: {
      mapping: Record<string, string>;
      rows: Record<string, unknown>[];
      default_currency?: string;
      match_threshold?: number;
    }
  ) =>
    request<ImportResponse>(`/api/tenders/${tenderId}/historical/import`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // ---- workspace ----
  listTenderItems: (tenderId: string) =>
    request<TenderItem[]>(`/api/tenders/${tenderId}/items`),
  addTenderItem: (
    tenderId: string,
    body: {
      item_name: string;
      quantity?: number | null;
      unit?: string | null;
      standard?: string | null;
      item_number?: number | null;
    }
  ) =>
    request<TenderItem>(`/api/tenders/${tenderId}/items`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteTenderItem: (tenderId: string, itemId: string) =>
    request<void>(`/api/tenders/${tenderId}/items/${itemId}`, {
      method: "DELETE",
    }),
  /** Item list (CSV / Excel): preview saves nothing; import adds / updates items. */
  previewItemList: (tenderId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<ImportPreview>(`/api/tenders/${tenderId}/items/preview`, { method: "POST", body: fd });
  },
  importItemList: (tenderId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<ImportPreview>(`/api/tenders/${tenderId}/items/import`, { method: "POST", body: fd });
  },
  comparison: (tenderId: string) =>
    request<ComparisonResponse>(`/api/workspace/${tenderId}/comparison`),
  addQuote: (
    tenderId: string,
    body: {
      tender_item_id: string;
      trader_id?: string | null;
      trader_name?: string | null; // a trader not in the list yet
      unit_price: number;
      currency: string;
      quote_date?: string | null;
      notes?: string | null;
    }
  ) =>
    request(`/api/workspace/${tenderId}/quotes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateItemNotes: (tenderId: string, itemId: string, notes: string) =>
    request(`/api/tenders/${tenderId}/items/${itemId}/notes`, {
      method: "PATCH",
      body: JSON.stringify({ notes }),
    }),
  selectQuote: (tenderId: string, quoteId: string) =>
    request(`/api/workspace/${tenderId}/quotes/${quoteId}/select`, {
      method: "PATCH",
    }),

  // ---- notifications ----
  listNotifications: () => request<AppNotification[]>("/api/notifications"),
  unreadCount: () =>
    request<{ unread: number }>("/api/notifications/unread-count"),
  markNotificationRead: (id: string) =>
    request<AppNotification>(`/api/notifications/${id}/read`, {
      method: "PATCH",
    }),
  markAllRead: () => request(`/api/notifications/read-all`, { method: "POST" }),
  getNotificationPrefs: () =>
    request<NotificationPrefs>("/api/notifications/preferences"),
  updateNotificationPrefs: (body: Partial<NotificationPrefs>) =>
    request<NotificationPrefs>("/api/notifications/preferences", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // ---- submissions ----
  listSubmissions: (tenderId: string) =>
    request<Submission[]>(`/api/tenders/${tenderId}/submissions`),
  createSubmission: (
    tenderId: string,
    body: { submitted_by?: string; notes?: string }
  ) =>
    request<Submission>(`/api/tenders/${tenderId}/submissions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  recordOutcome: (
    itemId: string,
    body: {
      outcome: string;
      awarded_price_lkr?: number | null;
      awarded_agent_name?: string | null;
      notes?: string | null;
    }
  ) =>
    request<SubmissionItem>(`/api/submissions/items/${itemId}/outcome`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  outcomesSummary: (tenderId: string) =>
    request<OutcomeSummary>(`/api/tenders/${tenderId}/outcomes-summary`),

  // ---- analytics ----
  competitorMatrix: () =>
    request<CompetitorMatrix>("/api/analytics/competitor-matrix"),
  winLoss: () => request<OutcomeSummary>("/api/analytics/win-loss"),
  analyticsOverview: () =>
    request<AnalyticsOverview>("/api/analytics/overview"),
  priceTrends: (minTenders = 1) =>
    request<PriceTrends>(`/api/analytics/price-trends?min_tenders=${minTenders}`),

  // ---- private files (auth-aware: a bare <a href> can't send the token) ----
  openDocumentFile: (docId: string) => openFile(`/api/documents/${docId}/file`),

  // ---- exports (auth-aware blob download) ----
  async downloadExport(
    tenderId: string,
    kind: "bid-schedule" | "bond-register" | "compliance-checklist"
  ) {
    const blob = await fetchBlob(
      `/api/tenders/${tenderId}/exports/${kind}.xlsx`
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kind}_${tenderId}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

/** Download an access-controlled file (e.g. a zip) under the given name. */
export async function downloadFile(path: string, filename: string) {
  const blob = await fetchBlob(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Open an access-controlled file (PDF / image) in a new tab. */
export async function openFile(path: string) {
  // Open the tab synchronously so the popup blocker allows it.
  const tab = window.open("", "_blank");
  try {
    const blob = await fetchBlob(path);
    const url = URL.createObjectURL(blob);
    if (tab) tab.location.href = url;
    else window.location.href = url;
  } catch (e) {
    tab?.close();
    throw e;
  }
}

export { ApiError };
