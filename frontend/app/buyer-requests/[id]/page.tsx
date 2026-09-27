"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getTokenRole } from "@/lib/api";
import { ArrowLeft, FileText, Send, Trash2, Truck, Upload } from "lucide-react";
import { DOC_TYPES, buyerAdmin, usd, type StaffRequestDetail } from "@/lib/buyer";
import { formatDateTime, formatSize } from "@/components/portal/format";
import BuyerStatusBadge from "@/components/buyer/BuyerStatusBadge";

const STAFF_LABEL = { new: "New", quoted: "Quoted", accepted: "Accepted", closed: "Closed" } as const;

interface Line {
  our_price: string;
  lead_time: string;
  quote_note: string;
}

export default function BuyerRequestReview() {
  const { id } = useParams() as { id: string };
  const [r, setR] = useState<StaffRequestDetail | null>(null);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [validUntil, setValidUntil] = useState("");
  const [quoteNotes, setQuoteNotes] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const router = useRouter();
  useEffect(() => setIsAdmin(getTokenRole() === "admin"), []);

  function load(next: StaffRequestDetail) {
    setR(next);
    setLines(Object.fromEntries(next.items.map((i) => [i.id, {
      our_price: i.our_price == null ? "" : String(i.our_price),
      lead_time: i.lead_time ?? "",
      quote_note: i.quote_note ?? "",
    }])));
    setValidUntil(next.quote_valid_until ?? "");
    setQuoteNotes(next.quote_notes ?? "");
  }

  useEffect(() => {
    buyerAdmin.request(id).then(load).catch((e) => setMsg({ ok: false, text: e.message }));
  }, [id]);

  if (!r) return <div className={msg ? "text-sm text-danger" : "text-sm text-muted"}>{msg?.text ?? "Loading…"}</div>;

  const closed = r.status === "closed";
  const quoteBody = () => ({
    items: r.items.map((i) => ({
      id: i.id,
      our_price: lines[i.id]?.our_price.trim() ? Number(lines[i.id].our_price) : null,
      lead_time: lines[i.id]?.lead_time.trim() || null,
      quote_note: lines[i.id]?.quote_note.trim() || null,
    })),
    quote_valid_until: validUntil || null,
    quote_notes: quoteNotes.trim() || null,
  });

  async function run(label: string, fn: () => Promise<StaffRequestDetail>, keepForm = false) {
    setBusy(true);
    setMsg(null);
    try {
      const next = await fn();
      if (keepForm) setR(next);
      else load(next);
      setMsg({ ok: true, text: label });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  }

  const save = () => run("Saved. The buyer sees it once you send the quote.", () => buyerAdmin.saveQuote(id, quoteBody()));
  const send = () => {
    if (!confirm(`Send this quote and the documents to ${r.buyer.name}? They'll get an email.`)) return;
    run("Quote sent to the buyer.", async () => {
      await buyerAdmin.saveQuote(id, quoteBody());
      return buyerAdmin.send(id);
    });
  };
  const setLine = (itemId: string, patch: Partial<Line>) => setLines({ ...lines, [itemId]: { ...lines[itemId], ...patch } });
  const requested = [...r.documents_required, ...DOC_TYPES.map((d) => d.key).filter((k) => !r.documents_required.includes(k))];

  return (
    <div className="space-y-5 max-w-6xl">
      <Link href="/buyer-requests" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> Buyer Requests
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-primary">
            <span className="mono">{r.reference}</span> · {r.buyer.name}
          </h1>
          <p className="text-sm text-muted">
            Received {formatDateTime(r.created_at)}
            {r.quoted_at && <> · quote sent {formatDateTime(r.quoted_at)}</>}
            {r.accepted_at && <> · <span className="text-success">accepted {formatDateTime(r.accepted_at)}</span></>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <BuyerStatusBadge status={r.status} label={STAFF_LABEL[r.status]} />
          {closed ? (
            <button className="btn-ghost" disabled={busy} onClick={() => run("Reopened.", () => buyerAdmin.reopen(id))}>Reopen</button>
          ) : (
            <button className="btn-ghost" disabled={busy}
              onClick={() => confirm("Close this request?") && run("Closed.", () => buyerAdmin.close(id))}>Close</button>
          )}
        </div>
      </div>

      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        {r.tender_id ? (
          <div className="text-sm">
            <div className="text-primary">
              Supplier tender <Link href={`/tenders/${r.tender_id}`} className="mono text-accent hover:underline">{r.tender_reference}</Link>
              {r.tender_published
                ? <span className="text-success"> · published to suppliers</span>
                : <span className="text-warning"> · not published yet</span>}
            </div>
            <div className="text-xs text-muted">
              Supplier offers and your margin (My Bids) show per item below. The buyer&apos;s name is never shown to suppliers.
            </div>
          </div>
        ) : (
          <div className="text-sm">
            <div className="text-primary">Need supplier prices?</div>
            <div className="text-xs text-muted">
              Make a private tender from these items and publish it on the supplier portal. The buyer stays anonymous.
            </div>
          </div>
        )}
        <div className="flex gap-2">
          {r.tender_id ? (
            <>
              {!r.tender_published && (
                <Link href={`/tenders/${r.tender_id}/portal`} className="btn-primary">Review &amp; publish</Link>
              )}
              <Link href={`/bids/${r.tender_id}`} className="btn-ghost">My Bids</Link>
            </>
          ) : (
            <button className="btn-primary" disabled={busy || closed}
              onClick={() => confirm("Create a private supplier tender from this request's items?") &&
                run("Supplier tender created. Check it and publish it to suppliers.", () => buyerAdmin.sourceFromSuppliers(id), true)}>
              <Truck size={15} /> Source from suppliers
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card p-4 text-sm space-y-1">
          <div className="label">Buyer</div>
          <p className="text-primary">{r.buyer.name}</p>
          <p className="text-muted">{[r.buyer.contact_person, r.buyer.country].filter(Boolean).join(" · ") || "—"}</p>
          {r.buyer.email && <a href={`mailto:${r.buyer.email}`} className="text-accent hover:underline block">{r.buyer.email}</a>}
          {r.buyer.phone && <p className="mono text-muted">{r.buyer.phone}</p>}
          <button className="text-xs text-muted hover:text-danger pt-1" disabled={busy}
            onClick={async () => {
              const next = r.buyer_status === "active" ? "blocked" : "active";
              if (next === "blocked" && !confirm(`Block ${r.buyer.name}? They won't be able to use the buyer portal.`)) return;
              await buyerAdmin.setBuyerStatus(r.buyer.id, next);
              setR({ ...r, buyer_status: next });
            }}>
            {r.buyer_status === "active" ? "Block this buyer" : "Blocked · unblock"}
          </button>
        </div>
        <div className="card p-4 text-sm space-y-1">
          <div className="label">Payment terms</div>
          <p className="text-primary">{r.payment_terms_label ?? "—"}</p>
          <div className="label pt-2">Documents asked for</div>
          <p className="text-primary">
            {r.documents_labels.map((l) => (l === "Other" && r.documents_other ? `Other: ${r.documents_other}` : l)).join(", ") || "—"}
          </p>
        </div>
        <div className="card p-4 text-sm space-y-1">
          <div className="label">Buyer&apos;s notes</div>
          <p className="text-primary whitespace-pre-line">{r.notes ?? "—"}</p>
          {r.spec_files.filter((f) => !f.request_item_id).map((f) => (
            <button key={f.id} onClick={() => buyerAdmin.openFile(f.id)} className="text-accent hover:underline block">{f.original_name}</button>
          ))}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">Items and our quote (USD per unit)</h2>
          <p className="text-[11px] text-muted">SPMC price history is for USECTA only; buyers never see it.</p>
        </div>
        <table className="w-full text-sm min-w-[1000px]">
          <thead>
            <tr className="text-left text-muted text-xs uppercase tracking-wide">
              <th className="px-4 py-2.5 font-medium">Item</th>
              <th className="px-4 py-2.5 font-medium">Qty</th>
              <th className="px-4 py-2.5 font-medium">Buyer target</th>
              <th className="px-4 py-2.5 font-medium">SPMC reference</th>
              {r.tender_id && <th className="px-4 py-2.5 font-medium">From suppliers</th>}
              <th className="px-4 py-2.5 font-medium w-32">Our price</th>
              <th className="px-4 py-2.5 font-medium w-36">Lead time</th>
              <th className="px-4 py-2.5 font-medium">Note to buyer</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((i) => {
              const l = lines[i.id] ?? { our_price: "", lead_time: "", quote_note: "" };
              const ref = i.reference;
              return (
                <tr key={i.id} className="border-t border-border align-top">
                  <td className="px-4 py-3 max-w-[260px] cell-wrap">
                    <div className="text-primary">{i.item_name}</div>
                    {i.specification && <div className="text-xs text-muted whitespace-pre-line">{i.specification}</div>}
                    {r.spec_files.filter((f) => f.request_item_id === i.id).map((f) => (
                      <button key={f.id} onClick={() => buyerAdmin.openFile(f.id)} className="text-xs text-accent hover:underline block">
                        {f.original_name}
                      </button>
                    ))}
                  </td>
                  <td className="px-4 py-3 mono text-muted whitespace-nowrap">{i.quantity?.toLocaleString("en-US")} {i.unit}</td>
                  <td className="px-4 py-3 mono text-muted whitespace-nowrap">{i.target_price != null ? usd(i.target_price) : "—"}</td>
                  <td className="px-4 py-3 text-xs">
                    {ref.matched_item ? (
                      <>
                        <div className="text-muted">{ref.matched_item}</div>
                        {ref.historical_lowest_usd != null && (
                          <div>Lowest <span className="mono text-success">{usd(ref.historical_lowest_usd)}</span>
                            <span className="text-muted"> {ref.historical_lowest_tender}</span></div>
                        )}
                        {ref.latest_tender_lowest_usd != null && (
                          <div>Latest <span className="mono text-primary">{usd(ref.latest_tender_lowest_usd)}</span>
                            <span className="text-muted"> {ref.latest_tender}</span></div>
                        )}
                      </>
                    ) : (
                      <span className="text-muted">No SPMC history</span>
                    )}
                  </td>
                  {r.tender_id && (
                    <td className="px-4 py-3 text-xs">
                      {i.sourcing ? (
                        <>
                          <div className="text-muted">{i.sourcing.offers} offer{i.sourcing.offers === 1 ? "" : "s"}</div>
                          {i.sourcing.supplier_price != null && (
                            <div>{i.sourcing.supplier_name ?? "Supplier"} <span className="mono">{usd(i.sourcing.supplier_price)}</span></div>
                          )}
                          {i.sourcing.bid_price != null ? (
                            <button className="text-accent hover:underline" disabled={closed}
                              title="Use My Bids price (supplier price + our margin)"
                              onClick={() => setLine(i.id, { our_price: String(i.sourcing!.bid_price) })}>
                              Use {usd(i.sourcing.bid_price)} (+{i.sourcing.margin_pct}%)
                            </button>
                          ) : i.sourcing.supplier_price != null ? (
                            <span className="text-muted">Set a margin in My Bids</span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <input className="input mono !px-2 !py-1" type="number" min="0" step="any" value={l.our_price}
                      disabled={closed} placeholder="USD" onChange={(e) => setLine(i.id, { our_price: e.target.value })} />
                  </td>
                  <td className="px-4 py-3">
                    <input className="input !px-2 !py-1 text-xs" value={l.lead_time} disabled={closed} maxLength={200}
                      placeholder="e.g. 3 weeks" onChange={(e) => setLine(i.id, { lead_time: e.target.value })} />
                  </td>
                  <td className="px-4 py-3">
                    <input className="input !px-2 !py-1 text-xs" value={l.quote_note} disabled={closed} maxLength={2000}
                      onChange={(e) => setLine(i.id, { quote_note: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="px-5 py-4 border-t border-border grid md:grid-cols-[180px_1fr] gap-4">
          <div>
            <label className="label">Quote valid until</label>
            <input className="input" type="date" value={validUntil} disabled={closed} onChange={(e) => setValidUntil(e.target.value)} />
          </div>
          <div>
            <label className="label">Notes to the buyer</label>
            <textarea className="input" rows={2} value={quoteNotes} disabled={closed} maxLength={4000}
              placeholder="e.g. CIF Colombo, packing, delivery" onChange={(e) => setQuoteNotes(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <h2 className="text-sm font-medium text-primary">Documents for the buyer</h2>
        <p className="text-[11px] text-muted">The buyer can download these once you send the quote. PDF, Word or images.</p>
        <div className="space-y-2">
          {requested.map((key) => (
            <DocSlot key={key} docKey={key} asked={r.documents_required.includes(key)}
              label={DOC_TYPES.find((d) => d.key === key)?.label + (key === "OTHER" && r.documents_other ? `: ${r.documents_other}` : "")}
              files={r.documents.filter((d) => d.doc_type === key)} disabled={closed || busy}
              onUpload={(f) => run("Document added.", () => buyerAdmin.uploadDocument(id, key, f), true)}
              onDelete={(fid) => run("Document removed.", () => buyerAdmin.deleteDocument(fid), true)} />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-ghost" onClick={save} disabled={busy || closed}>Save</button>
        <button className="btn-primary" onClick={send} disabled={busy || closed || r.status === "accepted"}>
          <Send size={15} /> {r.status === "quoted" ? "Send updated quote" : "Send quote to buyer"}
        </button>
        {msg && <span className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.text}</span>}
        {isAdmin && (
          <button className="ml-auto text-xs text-muted hover:text-danger inline-flex items-center gap-1" disabled={busy}
            onClick={async () => {
              if (!confirm(`Delete request ${r.reference} from ${r.buyer.name} permanently? The buyer won't see it any more.` +
                (r.tender_id ? ` The supplier tender ${r.tender_reference} is kept.` : ""))) return;
              setBusy(true);
              try {
                await buyerAdmin.remove(id);
                router.push("/buyer-requests");
              } catch (e) {
                setMsg({ ok: false, text: e instanceof Error ? e.message : "Could not delete" });
                setBusy(false);
              }
            }}>
            <Trash2 size={13} /> Delete request
          </button>
        )}
      </div>
    </div>
  );
}

function DocSlot({ docKey, label, asked, files, disabled, onUpload, onDelete }: {
  docKey: string;
  label: string;
  asked: boolean;
  files: StaffRequestDetail["documents"];
  disabled: boolean;
  onUpload: (f: File) => void;
  onDelete: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  if (!asked && files.length === 0) {
    return (
      <button className="text-xs text-muted hover:text-accent" disabled={disabled} onClick={() => input.current?.click()}>
        + Add {label}
        <input ref={input} type="file" className="hidden" accept=".pdf,.docx,.jpg,.jpeg,.png"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
      </button>
    );
  }
  return (
    <div className="border border-border rounded-md p-3 space-y-2" data-doc={docKey}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-primary">{label}{asked && <span className="text-xs text-muted"> · asked for</span>}</span>
        <button className="btn-ghost !py-1 !px-3 text-xs" disabled={disabled} onClick={() => input.current?.click()}>
          <Upload size={13} /> Upload
        </button>
        <input ref={input} type="file" className="hidden" accept=".pdf,.docx,.jpg,.jpeg,.png"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f); e.target.value = ""; }} />
      </div>
      {files.length === 0 ? (
        <p className="text-xs text-muted">Not uploaded yet.</p>
      ) : (
        files.map((f) => (
          <div key={f.id} className="flex items-center gap-2 text-xs">
            <FileText size={13} className="text-muted" />
            <button className="text-accent hover:underline truncate" onClick={() => buyerAdmin.openFile(f.id)}>{f.original_name}</button>
            <span className="text-muted">{formatSize(f.size_bytes)}</span>
            <button className="ml-auto text-muted hover:text-danger" disabled={disabled} title="Remove"
              onClick={() => confirm("Remove this document?") && onDelete(f.id)}>
              <Trash2 size={13} />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
