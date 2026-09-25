"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, ExternalLink, Globe, Lock } from "lucide-react";
import { portalAdmin, type AdminItemRow, type AdminTenderPortal } from "@/lib/portal";
import { useCurrency } from "@/lib/currency";
import { formatDate } from "@/lib/utils";
import { formatQty } from "@/components/portal/format";
import RequirementsEditor from "@/components/portal/RequirementsEditor";
import { ReferenceList, ReferenceUpload } from "@/components/portal/ReferenceFiles";

// Deadlines are Sri Lanka wall-clock times, stored without a timezone.
const toInput = (v: string | null) => (v ? v.slice(0, 16) : "");
const fromInput = (v: string) => (v ? `${v}:00` : null);

export default function TenderPortalSettings() {
  const { id } = useParams() as { id: string };
  const [t, setT] = useState<AdminTenderPortal | null>(null);
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [intro, setIntro] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function load(next: AdminTenderPortal) {
    setT(next);
    setTitle(next.portal_title ?? "");
    setDeadline(toInput(next.portal_deadline));
    setIntro(next.portal_intro ?? "");
  }

  useEffect(() => {
    portalAdmin.tender(id).then(load).catch((e) => setMsg({ ok: false, text: e.message }));
  }, [id]);

  if (!t) return <div className="text-sm text-muted">{msg?.text ?? "Loading…"}</div>;

  async function save(publish?: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      const next = await portalAdmin.updateTender(id, {
        portal_title: title.trim() || null,
        portal_deadline: fromInput(deadline),
        portal_intro: intro.trim() || null,
        ...(publish === undefined ? {} : { published_to_portal: publish }),
      });
      load(next);
      setMsg({
        ok: true,
        text: publish === true ? "Published — suppliers can now see this tender." : publish === false ? "Unpublished." : "Saved.",
      });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  const totalOffers = t.items.reduce((n, i) => n + i.offer_count, 0);
  const totalAccepted = t.items.reduce((n, i) => n + i.accepted_count, 0);

  async function downloadZip() {
    setMsg(null);
    try {
      await portalAdmin.downloadTenderZip(id, `${t!.reference.replace(/[\\/:*?"<>|]/g, "_")} accepted offer documents.zip`);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Download failed" });
    }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <Link href={`/tenders/${id}`} className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> Back to {t.reference}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">Supplier Portal · {t.reference}</h1>
          <p className="text-sm text-muted mt-1">
            Suppliers see only the portal title, deadline, introduction and item specifications —
            never the SPMC reference or closing date ({formatDate(t.closing_date)}).
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs ${
          t.published_to_portal ? "bg-success/15 text-success" : "bg-muted/15 text-muted"}`}>
          {t.published_to_portal ? <Globe size={13} /> : <Lock size={13} />}
          {t.published_to_portal ? "Published" : "Not published"}
        </span>
      </div>

      <div className="card p-5 space-y-4">
        <div className="grid md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="label">Title shown to suppliers *</label>
            <input className="input" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Pharmaceutical APIs & excipients — October 2026" />
          </div>
          <div>
            <label className="label">Quotation deadline (Sri Lanka time) *</label>
            <input className="input" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </div>
        </div>
        <div>
          <label className="label">Introduction for suppliers</label>
          <textarea className="input" rows={4} value={intro} onChange={(e) => setIntro(e.target.value)}
            placeholder="Delivery terms, packing, document expectations, anything suppliers should know." />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-ghost" disabled={busy} onClick={() => save()}>Save</button>
          {t.published_to_portal ? (
            <button className="btn-ghost text-danger" disabled={busy} onClick={() => save(false)}>Unpublish</button>
          ) : t.status === "active" ? (
            <button className="btn-primary" disabled={busy} onClick={() => save(true)}>Publish to suppliers</button>
          ) : (
            <span className="text-sm text-muted">This tender is {t.status}, so it can&apos;t be published.</span>
          )}
          <Link href={`/supplier-portal?status=&tender=${id}`} className="text-sm text-accent hover:underline inline-flex items-center gap-1">
            {totalOffers} offer{totalOffers === 1 ? "" : "s"} received <ExternalLink size={13} />
          </Link>
          {totalAccepted > 0 && (
            <button className="btn-ghost" onClick={downloadZip}>
              <Download size={15} /> Accepted offers&apos; documents (zip)
            </button>
          )}
          {msg && <span className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.text}</span>}
        </div>
      </div>

      <div className="card p-5 space-y-4">
        <div>
          <h2 className="text-sm font-medium text-primary">Reference documents for suppliers</h2>
          <p className="text-[11px] text-muted">
            Shown under the tender title on the supplier portal (e.g. tender instructions, specifications).
            Sample letters for the supporting documents are shared by all tenders:{" "}
            <Link href="/supplier-portal/samples" className="text-accent hover:underline">Sample documents</Link>.
          </p>
        </div>
        <ReferenceList
          files={t.references}
          empty="No reference documents."
          onOpen={(r) => portalAdmin.openReference(r).catch((e) => setMsg({ ok: false, text: e.message }))}
          onDelete={async (r) => {
            try {
              await portalAdmin.deleteReference(r.id);
              setT({ ...t, references: t.references.filter((x) => x.id !== r.id) });
            } catch (e) {
              setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not delete" });
            }
          }}
        />
        <ReferenceUpload
          titlePlaceholder="e.g. Tender instructions"
          onUpload={async (title, file) => setT(await portalAdmin.uploadTenderReference(id, title, file))}
        />
      </div>

      <RequirementsEditor tender={t} onSaved={setT} />

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">Items and specifications ({t.items.length})</h2>
          <p className="text-[11px] text-muted">
            The specification is what suppliers read. If left empty, the item description from the tender is shown.
          </p>
        </div>
        <div className="divide-y divide-border">
          {t.items.map((i) => (
            <ItemRow key={i.id} item={i} tenderId={id} onSaved={(row) =>
              setT({ ...t, items: t.items.map((x) => (x.id === row.id ? row : x)) })} />
          ))}
        </div>
      </div>
    </div>
  );
}

function ItemRow({ item, tenderId, onSaved }: { item: AdminItemRow; tenderId: string; onSaved: (r: AdminItemRow) => void }) {
  const { money } = useCurrency();
  const [spec, setSpec] = useState(item.specification ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirty = spec !== (item.specification ?? "");

  async function save() {
    setBusy(true);
    try {
      onSaved(await portalAdmin.updateItemSpec(item.id, spec));
      setSaved(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-4 grid lg:grid-cols-[1fr_1.4fr_auto] gap-4">
      <div>
        <div className="text-sm text-primary">
          <span className="mono text-xs text-muted mr-2">#{item.item_number ?? "—"}</span>
          {item.name}
        </div>
        <div className="text-xs text-muted mt-0.5">Quantity {formatQty(item.quantity, item.unit)}</div>
        <div className="text-[11px] text-muted mt-0.5">
          {item.matched_item ? `Price history matched to: ${item.matched_item}` : "Not matched to the Item Master"}
        </div>
      </div>
      <div className="space-y-1">
        <textarea className="input text-xs" rows={2} value={spec} placeholder={item.raw_item_name ?? ""}
          onChange={(e) => { setSpec(e.target.value); setSaved(false); }} />
        {(dirty || saved) && (
          <div className="flex items-center gap-2">
            {dirty && <button className="btn-ghost !py-0.5 !px-2 text-xs" disabled={busy} onClick={save}>Save specification</button>}
            {saved && !dirty && <span className="text-xs text-success">Saved</span>}
          </div>
        )}
      </div>
      <div className="text-xs text-right space-y-0.5 min-w-[140px]">
        <Link href={`/supplier-portal?status=&tender=${tenderId}`} className="text-accent hover:underline block">
          {item.offer_count} offer{item.offer_count === 1 ? "" : "s"}
        </Link>
        {item.submitted_count > 0 && <div className="text-accent">{item.submitted_count} to review</div>}
        {item.accepted_count > 0 && <div className="text-success">{item.accepted_count} accepted</div>}
        {item.best_price_lkr != null && <div className="text-muted mono">best {money(item.best_price_lkr)}</div>}
      </div>
    </div>
  );
}
