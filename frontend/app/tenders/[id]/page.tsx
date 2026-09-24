"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { BidBond, TenderDetail } from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/utils";
import CountdownBadge from "@/components/shared/CountdownBadge";
import StatusBadge from "@/components/shared/StatusBadge";
import EditTenderForm from "@/components/tenders/EditTenderForm";

export default function TenderDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [tender, setTender] = useState<TenderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showBond, setShowBond] = useState(false);
  const [editing, setEditing] = useState(false);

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
          </div>
          <p className="text-sm text-muted mt-1">
            {tender.title ?? "Untitled tender"} · {tender.authority}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => setEditing(!editing)}>
            <Pencil size={14} /> Edit
          </button>
          <Link href={`/tenders/${id}/upload`} className="btn-ghost">
            Upload Historical
          </Link>
          <Link href={`/tenders/${id}/documents`} className="btn-ghost">
            Documents
          </Link>
          <Link href={`/tenders/${id}/submission`} className="btn-ghost">
            Submission
          </Link>
          {/* Only active tenders can be sent to suppliers. */}
          {(tender.status === "active" || tender.published_to_portal) && (
            <Link href={`/tenders/${id}/portal`} className="btn-ghost">
              Supplier Portal
            </Link>
          )}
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="label">Closing date</div>
          <div className="text-primary">{formatDate(tender.closing_date)}</div>
          <div className="mt-2">
            <CountdownBadge date={tender.closing_date} />
          </div>
        </div>
        <div className="card p-5">
          <div className="label">Pre-bid meeting</div>
          <div className="text-primary">{formatDate(tender.pre_bid_date)}</div>
        </div>
        <div className="card p-5">
          <div className="label">Submission address</div>
          <div className="text-primary text-sm">
            {tender.submission_address ?? "—"}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="label mb-2">Exports</div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-ghost text-xs"
            onClick={() => api.downloadExport(id, "bid-schedule")}
          >
            Bid Schedule (xlsx)
          </button>
          <button
            className="btn-ghost text-xs"
            onClick={() => api.downloadExport(id, "bond-register")}
          >
            Bond Register (xlsx)
          </button>
          <button
            className="btn-ghost text-xs"
            onClick={() => api.downloadExport(id, "compliance-checklist")}
          >
            Compliance Checklist (xlsx)
          </button>
        </div>
      </div>

      {tender.notes && (
        <div className="card p-5">
          <div className="label">Notes</div>
          <div className="text-sm text-primary whitespace-pre-wrap">
            {tender.notes}
          </div>
        </div>
      )}

      <div className="card">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">Bid Bonds</h2>
          <button
            onClick={() => setShowBond((s) => !s)}
            className="text-xs text-accent hover:underline inline-flex items-center gap-1"
          >
            <Plus size={14} /> Add bond
          </button>
        </div>

        {showBond && (
          <BidBondForm
            tenderId={id}
            onSaved={() => {
              setShowBond(false);
              load();
            }}
          />
        )}

        {tender.bid_bonds.length === 0 ? (
          <div className="p-5 text-sm text-muted">No bid bonds recorded.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-5 py-2 font-medium">Bank</th>
                <th className="px-5 py-2 font-medium">Amount</th>
                <th className="px-5 py-2 font-medium">Issued</th>
                <th className="px-5 py-2 font-medium">Expiry</th>
                <th className="px-5 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {tender.bid_bonds.map((b) => (
                <tr key={b.id} className="border-t border-border">
                  <td className="px-5 py-3 text-primary">{b.bank_name ?? "—"}</td>
                  <td className="px-5 py-3 mono text-primary">
                    {formatMoney(b.amount, b.currency)}
                  </td>
                  <td className="px-5 py-3 text-muted">{formatDate(b.issue_date)}</td>
                  <td className="px-5 py-3 text-muted">{formatDate(b.expiry_date)}</td>
                  <td className="px-5 py-3">
                    <StatusBadge status={b.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function BidBondForm({
  tenderId,
  onSaved,
}: {
  tenderId: string;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Partial<BidBond>>({
    currency: "LKR",
    status: "active",
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api.addBidBond(tenderId, {
        bank_name: form.bank_name || null,
        amount: form.amount || null,
        currency: form.currency || "LKR",
        issue_date: form.issue_date || null,
        expiry_date: form.expiry_date || null,
        status: form.status || "active",
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="px-5 py-4 border-b border-border grid grid-cols-2 md:grid-cols-3 gap-3 bg-bg/40">
      <div>
        <label className="label">Bank</label>
        <input
          className="input"
          onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
        />
      </div>
      <div>
        <label className="label">Amount</label>
        <input
          className="input mono"
          type="number"
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
      </div>
      <div>
        <label className="label">Currency</label>
        <input
          className="input"
          value={form.currency ?? "LKR"}
          onChange={(e) => setForm({ ...form, currency: e.target.value })}
        />
      </div>
      <div>
        <label className="label">Issue date</label>
        <input
          className="input"
          type="date"
          onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
        />
      </div>
      <div>
        <label className="label">Expiry date</label>
        <input
          className="input"
          type="date"
          onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
        />
      </div>
      <div className="flex items-end">
        <button className="btn-primary w-full justify-center" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save bond"}
        </button>
      </div>
    </div>
  );
}
