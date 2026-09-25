/** Supplier portal API client + types (supplier side and USECTA staff side). */
import { downloadFile, openFile, request, setTokens } from "./api";

// ---------------------------------------------------------------- types
export type OfferStatus =
  | "draft"
  | "submitted"
  | "changes_requested"
  | "accepted"
  | "rejected"
  | "documents_submitted"
  | "complete";

export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  draft: "Draft",
  submitted: "Under review",
  changes_requested: "Changes requested",
  accepted: "Accepted",
  rejected: "Rejected",
  documents_submitted: "Documents under review",
  complete: "Complete",
};

export const STAGE2_STATUSES: OfferStatus[] = ["accepted", "documents_submitted", "complete"];

/** Documents staff can ask for after acceptance; OTHER takes any label. */
export const STAGE2_DOC_TYPES = [
  "SAQ", "MFG_LICENSE", "GMP", "BUSINESS_LICENSE", "CERTIFICATIONS", "DMF", "PRODUCT_INFO",
  "MAL", "POA", "MSDS", "OTHER",
] as const;

export const DOC_LABEL: Record<string, string> = {
  COA: "Certificate of Analysis (COA)",
  QUOTATION: "Quotation letter",
  SAQ: "Duly filled Supplier Approval Questionnaire (SAQ)",
  MFG_LICENSE: "Copy of Manufacturing License",
  GMP: "GMP certificate(s)",
  BUSINESS_LICENSE: "Copy of Business License or Permit (trader)",
  CERTIFICATIONS: "Other certifications (ISO, WHO, etc.)",
  DMF: "Drug Master File (DMF)",
  PRODUCT_INFO: "Other product information",
  MAL: "Manufacturer Authorization Letter",
  POA: "Power of Attorney letter",
  MSDS: "Material Safety Data Sheet (MSDS)",
  OTHER: "Any other documents",
};

export const CURRENCIES = ["USD", "EUR", "LKR", "GBP", "INR", "CNY"] as const;

export interface SupplierProfile {
  id: string;
  name: string;
  business_type: string | null;
  country: string | null;
  address: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
}

export interface PortalMe {
  user_id: string;
  name: string;
  email: string;
  email_verified: boolean;
  verification_required: boolean;
  supplier: SupplierProfile;
}

export interface PortalTenderSummary {
  id: string;
  title: string;
  intro: string | null;
  deadline: string | null;
  is_open: boolean;
  item_count: number;
  my_offer_count: number;
}

export interface MyOfferBrief {
  id: string;
  status: OfferStatus;
  unit_price: number | null;
  currency: string | null;
  manufacturer_name: string | null;
}

export interface PortalItem {
  id: string;
  item_number: number | null;
  name: string;
  specification: string | null;
  quantity: number | null;
  unit: string | null;
  my_offers: MyOfferBrief[];
}

/** A file USECTA gives suppliers: a tender reference document or a sample
 *  (sample letter / blank form) from the shared library. */
export interface ReferenceDoc {
  id: string;
  kind: "tender" | "sample";
  doc_type: string | null; // sample: the document it is a sample of; null = general
  doc_label: string | null;
  title: string;
  original_name: string | null;
  content_type: string | null;
  size_bytes: number | null;
  uploaded_at: string;
}

export interface PortalTenderDetail extends PortalTenderSummary {
  items: PortalItem[];
  references: ReferenceDoc[];
}

export interface OfferFields {
  manufacturer_name: string | null;
  manufacturer_country: string | null;
  unit_price: number | null;
  tt_unit_price: number | null;
  currency: string | null;
  price_unit: string | null;
  lead_time: string | null;
  validity_date: string | null;
  remarks: string | null;
  /** Have you supplied USECTA with this manufacturer before? (No -> SAQ needed) */
  supplied_before: boolean | null;
}

export interface OfferDocument {
  id: string;
  doc_type: string;
  doc_label: string;
  stage: number;
  original_name: string | null;
  content_type: string | null;
  size_bytes: number | null;
  version: number;
  uploaded_at: string;
  requirement_id: string | null;
  review_status: "pending" | "approved" | "replace_requested";
  review_note: string | null;
}

export interface Requirement {
  id: string;
  doc_type: string;
  label: string;
  required: boolean;
  saq_part: boolean; // part of the Supplier Approval Questionnaire
  trader_only: boolean;
}

export interface RequirementStatus extends Requirement {
  document: OfferDocument | null;
  included_in_saq: boolean;
}

export interface PortalNotification {
  id: string;
  title: string | null;
  message: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
}

export interface OfferMessage {
  id: string;
  author_side: "staff" | "supplier" | "system";
  author_name: string | null;
  kind: "message" | "status";
  body: string;
  created_at: string;
}

export interface Offer extends OfferFields {
  id: string;
  status: OfferStatus;
  tender_id: string;
  tender_title: string;
  tender_item_id: string;
  item_number: number | null;
  item_name: string;
  quantity: number | null;
  unit: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
  updated_at: string;
  can_edit: boolean;
  missing_documents: string[];
}

export interface OfferDetail extends Offer {
  specification: string | null;
  deadline: string | null;
  documents: OfferDocument[];
  messages: OfferMessage[];
  requirements: RequirementStatus[];
  stage2_missing: string[];
  can_upload_documents: boolean;
  saq_required: boolean;
  /** Ask "Have you supplied USECTA with this manufacturer before?" */
  asks_supplied_before: boolean;
  samples: ReferenceDoc[];
}

// staff side
export interface AdminItemRow {
  id: string;
  item_number: number | null;
  name: string;
  matched_item: string | null; // Item Master entry used for price history
  raw_item_name: string | null;
  specification: string | null;
  quantity: number | null;
  unit: string | null;
  offer_count: number;
  submitted_count: number;
  accepted_count: number;
  best_price_lkr: number | null;
}

export interface AdminTenderPortal {
  id: string;
  reference: string;
  status: string | null;
  closing_date: string | null;
  published_to_portal: boolean;
  portal_title: string | null;
  portal_intro: string | null;
  portal_deadline: string | null;
  items: AdminItemRow[];
  tender_type: "spmc" | "private";
  requirements: Requirement[];
  references: ReferenceDoc[];
}

export interface StaffOfferRow {
  id: string;
  status: OfferStatus;
  supplier_id: string;
  supplier_name: string;
  tender_id: string;
  tender_reference: string;
  tender_title: string;
  tender_item_id: string;
  item_number: number | null;
  item_name: string;
  matched_item: string | null; // Item Master entry used for price history
  manufacturer_name: string | null;
  unit_price: number | null;
  tt_unit_price: number | null;
  currency: string | null;
  price_lkr: number | null;
  submitted_at: string | null;
  updated_at: string;
  document_count: number;
  message_count: number;
}

export interface BenchmarkRow {
  tender_reference: string;
  lowest_price: number | null;
  lowest_currency: string | null;
  lowest_price_lkr: number | null;
  lowest_price_usd: number | null;
  lowest_by: string | null;
  usecta_price_lkr: number | null;
  usecta_price_usd: number | null;
}

export interface StaffOfferDetail extends StaffOfferRow {
  manufacturer_country: string | null;
  price_unit: string | null;
  lead_time: string | null;
  validity_date: string | null;
  remarks: string | null;
  specification: string | null;
  quantity: number | null;
  unit: string | null;
  decided_at: string | null;
  decision_note: string | null;
  supplier_contact: string | null;
  supplier_email: string | null;
  supplier_phone: string | null;
  supplier_country: string | null;
  documents: OfferDocument[];
  messages: OfferMessage[];
  benchmarks: BenchmarkRow[];
  requirements: RequirementStatus[];
  stage2_missing: string[];
  saq_required: boolean;
  supplied_before: boolean | null;
  spmc: boolean; // false = private tender (no SAQ)
}

export interface SupplierUser {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  is_active: boolean;
  created_at: string;
}

export interface AdminSupplierRow extends SupplierProfile {
  status: "active" | "blocked";
  trader_id: string | null;
  created_at: string;
  users: SupplierUser[];
  offer_count: number;
}

export interface PortalSummary {
  awaiting_review: number;
  published_tenders: number;
  suppliers: number;
  counts: Record<string, number>; // offers per status (no drafts)
}

export interface RegisterBody {
  company_name: string;
  business_type: "trader" | "manufacturer" | "both";
  country: string;
  contact_person: string;
  phone?: string;
  email: string;
  password: string;
  address?: string;
  website?: string;
}

const json = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

/** PDFs and images open in a new tab; Word files download. */
function showReference(path: string, ref: ReferenceDoc) {
  const viewable = /^(application\/pdf|image\/)/.test(ref.content_type ?? "");
  return viewable ? openFile(path) : downloadFile(path, ref.original_name ?? ref.title);
}

function referenceForm(title: string, file: File, docType?: string) {
  const fd = new FormData();
  fd.append("title", title);
  if (docType !== undefined) fd.append("doc_type", docType);
  fd.append("file", file);
  return { method: "POST", body: fd };
}
const patch = (body: unknown) => ({ method: "PATCH", body: JSON.stringify(body) });

// ---------------------------------------------------------------- supplier API
export const portal = {
  async register(body: RegisterBody) {
    const t = await request<{ access_token: string; refresh_token: string }>(
      "/api/portal/auth/register",
      json(body)
    );
    setTokens(t.access_token, t.refresh_token);
  },
  verifyEmail: (token: string) =>
    request<{ status: string }>("/api/portal/auth/verify-email", json({ token })),
  forgotPassword: (email: string) =>
    request<{ status: string }>("/api/portal/auth/forgot-password", json({ email })),
  resetPassword: (token: string, password: string) =>
    request<{ status: string }>(
      "/api/portal/auth/reset-password",
      json({ token, password })
    ),
  resendVerification: () =>
    request<{ status: string }>("/api/portal/resend-verification", { method: "POST" }),

  me: () => request<PortalMe>("/api/portal/me"),
  updateProfile: (body: Partial<SupplierProfile>) =>
    request<SupplierProfile>("/api/portal/profile", patch(body)),

  tenders: () => request<PortalTenderSummary[]>("/api/portal/tenders"),
  tender: (id: string) => request<PortalTenderDetail>(`/api/portal/tenders/${id}`),

  offers: () => request<Offer[]>("/api/portal/offers"),
  offer: (id: string) => request<OfferDetail>(`/api/portal/offers/${id}`),
  createOffer: (tenderItemId: string) =>
    request<OfferDetail>(`/api/portal/items/${tenderItemId}/offers`, { method: "POST" }),
  updateOffer: (id: string, body: Partial<OfferFields>) =>
    request<OfferDetail>(`/api/portal/offers/${id}`, patch(body)),
  deleteOffer: (id: string) =>
    request<void>(`/api/portal/offers/${id}`, { method: "DELETE" }),
  submitOffer: (id: string) =>
    request<OfferDetail>(`/api/portal/offers/${id}/submit`, { method: "POST" }),
  uploadDocument: (id: string, docType: string, file: File) => {
    const fd = new FormData();
    fd.append("doc_type", docType);
    fd.append("file", file);
    return request<OfferDetail>(`/api/portal/offers/${id}/documents`, {
      method: "POST",
      body: fd,
    });
  },
  deleteDocument: (offerId: string, docId: string) =>
    request<OfferDetail>(`/api/portal/offers/${offerId}/documents/${docId}`, {
      method: "DELETE",
    }),
  openDocument: (docId: string) => openFile(`/api/portal/documents/${docId}/file`),
  sendMessage: (id: string, body: string) =>
    request<OfferDetail>(`/api/portal/offers/${id}/messages`, json({ body })),
  uploadRequirementDocument: (id: string, requirementId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<OfferDetail>(
      `/api/portal/offers/${id}/requirements/${requirementId}/document`,
      { method: "POST", body: fd }
    );
  },
  submitDocuments: (id: string) =>
    request<OfferDetail>(`/api/portal/offers/${id}/submit-documents`, { method: "POST" }),
  setIncludedInSaq: (id: string, requirementId: string, included: boolean) =>
    request<OfferDetail>(
      `/api/portal/offers/${id}/requirements/${requirementId}/included-in-saq`,
      json({ included })
    ),
  notifications: () => request<PortalNotification[]>("/api/portal/notifications"),
  markNotificationRead: (id: string) =>
    request<PortalNotification>(`/api/portal/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request<{ status: string }>("/api/portal/notifications/read-all", { method: "POST" }),
  openReference: (ref: ReferenceDoc) => showReference(`/api/portal/references/${ref.id}/file`, ref),
  downloadSamples: (offerId: string, filename: string) =>
    downloadFile(`/api/portal/offers/${offerId}/samples.zip`, filename),
};

// ---------------------------------------------------------------- staff API
export const portalAdmin = {
  summary: (tenderId?: string) =>
    request<PortalSummary>(`/api/portal-admin/summary${tenderId ? `?tender_id=${tenderId}` : ""}`),
  tender: (id: string) => request<AdminTenderPortal>(`/api/portal-admin/tenders/${id}`),
  updateTender: (
    id: string,
    body: Partial<
      Pick<
        AdminTenderPortal,
        "published_to_portal" | "portal_title" | "portal_intro" | "portal_deadline"
      >
    >
  ) => request<AdminTenderPortal>(`/api/portal-admin/tenders/${id}`, patch(body)),
  updateItemSpec: (itemId: string, specification: string) =>
    request<AdminItemRow>(`/api/portal-admin/tender-items/${itemId}`, patch({ specification })),
  offers: (params: { status?: string; tender_id?: string; tender_item_id?: string } = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][]
    ).toString();
    return request<StaffOfferRow[]>(`/api/portal-admin/offers${qs ? `?${qs}` : ""}`);
  },
  offer: (id: string) => request<StaffOfferDetail>(`/api/portal-admin/offers/${id}`),
  decide: (
    id: string,
    action: "accept" | "reject" | "request_changes" | "complete",
    note?: string
  ) =>
    request<StaffOfferDetail>(`/api/portal-admin/offers/${id}/decision`, json({ action, note })),
  setSaqRequired: (id: string, saqRequired: boolean) =>
    request<StaffOfferDetail>(`/api/portal-admin/offers/${id}/saq`, patch({ saq_required: saqRequired })),
  askSeparately: (id: string, requirementId: string, note: string) =>
    request<StaffOfferDetail>(
      `/api/portal-admin/offers/${id}/requirements/${requirementId}/ask-separately`,
      json({ note })
    ),
  sendMessage: (id: string, body: string) =>
    request<StaffOfferDetail>(`/api/portal-admin/offers/${id}/messages`, json({ body })),
  openDocument: (docId: string) => openFile(`/api/portal-admin/documents/${docId}/file`),
  reviewDocument: (docId: string, action: "approve" | "replace", note?: string) =>
    request<StaffOfferDetail>(`/api/portal-admin/documents/${docId}/review`, json({ action, note })),
  setRequirements: (
    tenderId: string,
    list: {
      id?: string;
      doc_type: string;
      label: string;
      required: boolean;
      saq_part: boolean;
      trader_only: boolean;
    }[]
  ) =>
    request<AdminTenderPortal>(`/api/portal-admin/tenders/${tenderId}/requirements`, {
      method: "PUT",
      body: JSON.stringify(list),
    }),
  downloadOfferZip: (offerId: string, filename: string) =>
    downloadFile(`/api/portal-admin/offers/${offerId}/documents.zip`, filename),
  downloadTenderZip: (tenderId: string, filename: string) =>
    downloadFile(`/api/portal-admin/tenders/${tenderId}/documents.zip`, filename),
  suppliers: () => request<AdminSupplierRow[]>("/api/portal-admin/suppliers"),
  updateSupplier: (id: string, body: { status?: string; trader_id?: string | null }) =>
    request<AdminSupplierRow>(`/api/portal-admin/suppliers/${id}`, patch(body)),
  samples: () => request<ReferenceDoc[]>("/api/portal-admin/samples"),
  uploadSample: (title: string, docType: string, file: File) =>
    request<ReferenceDoc[]>("/api/portal-admin/samples", referenceForm(title, file, docType)),
  uploadTenderReference: (tenderId: string, title: string, file: File) =>
    request<AdminTenderPortal>(
      `/api/portal-admin/tenders/${tenderId}/references`,
      referenceForm(title, file)
    ),
  deleteReference: (id: string) =>
    request<void>(`/api/portal-admin/references/${id}`, { method: "DELETE" }),
  openReference: (ref: ReferenceDoc) => showReference(`/api/portal-admin/references/${ref.id}/file`, ref),
  verifyUser: (supplierId: string, userId: string) =>
    request<AdminSupplierRow>(
      `/api/portal-admin/suppliers/${supplierId}/users/${userId}/verify`,
      { method: "POST" }
    ),
};

