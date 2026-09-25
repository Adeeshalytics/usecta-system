"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, Upload } from "lucide-react";
import { api } from "@/lib/api";
import type { ComparisonResponse, ItemComparison } from "@/lib/types";
import CountdownBadge from "@/components/shared/CountdownBadge";
import EmptyState from "@/components/shared/EmptyState";
import ComparisonTable from "@/components/workspace/ComparisonTable";
import LowestPriceDrawer from "@/components/workspace/LowestPriceDrawer";
import QuoteEntryForm from "@/components/workspace/QuoteEntryForm";

export default function WorkspacePage() {
  const params = useParams();
  const id = params.id as string;
  const [data, setData] = useState<ComparisonResponse | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawerItem, setDrawerItem] = useState<ItemComparison | null>(null);
  const [quoteItem, setQuoteItem] = useState<ItemComparison | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api.comparison(id).then(setData).finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
    api.getTender(id).then((t) => setClosing(t.closing_date));
  }, [id, load]);

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await api.uploadItems(id, file);
    if (fileRef.current) fileRef.current.value = "";
    load();
  }

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      <Link
        href={`/tenders/${id}`}
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to tender
      </Link>

      <div className="sticky top-16 z-10 -mx-6 px-6 py-3 bg-bg/90 backdrop-blur border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-4">
          <h1 className="text-lg font-semibold text-primary mono">
            {data?.tender_reference ?? "…"}
          </h1>
          <CountdownBadge date={closing} />
          {summary && (
            <div className="flex items-center gap-3 text-xs text-muted">
              <span>{summary.total} items</span>
              <span className="text-success">{summary.ready} ready</span>
              <span className="text-warning">
                {summary.pending_quotes} pending
              </span>
              <span className="text-danger">{summary.flagged} flagged</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            className="btn-ghost"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} /> Upload Items
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.pdf"
            className="hidden"
            onChange={onUpload}
          />
          <button className="btn-primary" onClick={() => setShowAdd(true)}>
            <Plus size={16} /> Add Item
          </button>
        </div>
      </div>

      {showAdd && (
        <AddItemInline
          tenderId={id}
          onClose={() => setShowAdd(false)}
          onSaved={() => {
            setShowAdd(false);
            load();
          }}
        />
      )}

      {loading ? (
        <div className="card p-6 text-sm text-muted">Loading comparison…</div>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No items in this workspace yet"
          description="Upload an Excel/PDF item list or add items manually. Each item is auto-matched to your Item Master and benchmarked against historical prices."
        />
      ) : (
        <ComparisonTable
          items={data.items}
          onOpenDrawer={setDrawerItem}
          onAddQuote={setQuoteItem}
          onSelectQuote={async (quoteId) => {
            await api.selectQuote(id, quoteId);
            load();
          }}
          onSaveNotes={async (item, notes) => {
            await api.updateItemNotes(id, item.tender_item_id, notes);
            load();
          }}
        />
      )}

      <LowestPriceDrawer item={drawerItem} onClose={() => setDrawerItem(null)} />
      {quoteItem && (
        <QuoteEntryForm
          tenderId={id}
          item={quoteItem}
          onClose={() => setQuoteItem(null)}
          onSaved={() => {
            setQuoteItem(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function AddItemInline({
  tenderId,
  onClose,
  onSaved,
}: {
  tenderId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    item_name: "",
    quantity: "",
    unit: "",
    standard: "",
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.item_name.trim()) return;
    setSaving(true);
    try {
      await api.addTenderItem(tenderId, {
        item_name: form.item_name.trim(),
        quantity: form.quantity ? parseFloat(form.quantity) : null,
        unit: form.unit || null,
        standard: form.standard || null,
      });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
      <div className="md:col-span-2">
        <label className="label">Item name</label>
        <input
          className="input"
          value={form.item_name}
          onChange={(e) => setForm({ ...form, item_name: e.target.value })}
          placeholder="Paracetamol BP"
        />
      </div>
      <div>
        <label className="label">Quantity</label>
        <input
          className="input mono"
          type="number"
          value={form.quantity}
          onChange={(e) => setForm({ ...form, quantity: e.target.value })}
        />
      </div>
      <div>
        <label className="label">Unit</label>
        <input
          className="input"
          value={form.unit}
          onChange={(e) => setForm({ ...form, unit: e.target.value })}
        />
      </div>
      <div className="flex gap-2">
        <button className="btn-primary" onClick={save} disabled={saving}>
          {saving ? "…" : "Add"}
        </button>
        <button className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
