"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { api, getTokenRole } from "@/lib/api";
import type { TenderDetail } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import CountdownBadge from "@/components/shared/CountdownBadge";
import StatusBadge from "@/components/shared/StatusBadge";
import BidSecurityCard from "@/components/tenders/BidSecurityCard";
import { TenderTypeTag } from "@/components/tenders/TenderType";
import EditTenderForm from "@/components/tenders/EditTenderForm";
import DeleteTenderDialog from "@/components/tenders/DeleteTenderDialog";

export default function TenderDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [tender, setTender] = useState<TenderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const router = useRouter();
  useEffect(() => setIsAdmin(getTokenRole() === "admin"), []);

  function load() {
    api
      .getTender(id)
      .then(setTender)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <div className="text-sm text-muted">Loading…</div>;
  if (!tender) return <div className="text-sm text-danger">Tender not found.</div>;
  // Historical results and bid bonds are SPMC things; private tenders have neither.
  const spmc = tender.tender_type !== "private";

  return (
    <div className="space-y-6 max-w-5xl">
      <Link
        href="/tenders"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to tenders
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold text-primary mono">
              {tender.reference}
            </h1>
            <StatusBadge status={tender.status} />
            <TenderTypeTag type={tender.tender_type} />
          </div>
          <p className="text-sm text-muted mt-1">
            {tender.title ?? "Untitled tender"} · {tender.authority}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => setEditing(!editing)}>
            <Pencil size={14} /> Edit
          </button>
          {spmc && (
            <Link href={`/tenders/${id}/upload`} className="btn-ghost">
              Upload Historical
            </Link>
          )}
          <Link href={`/tenders/${id}/documents`} className="btn-ghost">
            Documents
          </Link>
          {/* Only active tenders can be sent to suppliers. */}
          {(tender.status === "active" || tender.published_to_portal) && (
            <Link href={`/tenders/${id}/portal`} className="btn-ghost">
              Supplier Portal
            </Link>
          )}
          <Link href={`/bids/${id}`} className="btn-ghost">
            My Bids
          </Link>
          <Link href={`/tenders/${id}/workspace`} className="btn-primary">
            Open Workspace
          </Link>
        </div>
      </div>

      {editing && (
        <EditTenderForm
          tender={tender}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
          }}
        />
      )}

      <div className="card p-5 max-w-sm">
        <div className="label">Closing date</div>
        <div className="text-primary">{formatDate(tender.closing_date)}</div>
        <div className="mt-2">
          <CountdownBadge date={tender.closing_date} />
        </div>
      </div>

      {tender.notes && (
        <div className="card p-5">
          <div className="label">Notes</div>
          <div className="text-sm text-primary whitespace-pre-wrap">{tender.notes}</div>
        </div>
      )}

      {spmc && <BidSecurityCard tenderId={id} />}

      {isAdmin && (
        <div className="card p-5 border-danger/30 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-primary">Delete this tender</div>
            <p className="text-xs text-muted">
              Permanently removes the tender with its items, prices, quotes, supplier offers and files.
            </p>
          </div>
          <button className="btn border border-danger/40 text-danger hover:bg-danger/10" onClick={() => setDeleting(true)}>
            <Trash2 size={15} /> Delete tender
          </button>
        </div>
      )}
      {deleting && (
        <DeleteTenderDialog
          tenderId={id}
          reference={tender.reference}
          onClose={() => setDeleting(false)}
          onDeleted={() => router.push("/tenders")}
        />
      )}
    </div>
  );
}
