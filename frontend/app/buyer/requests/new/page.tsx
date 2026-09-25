"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Paperclip, Plus, Trash2 } from "lucide-react";
import { DOC_TYPES, PAYMENT_TERMS, UNITS, buyerApi } from "@/lib/buyer";

interface Line {
  item_name: string;
  quantity: string;
  unit: string;
  target_price: string;
  specification: string;
  file: File | null;
}

const EMPTY_LINE: Line = { item_name: "", quantity: "", unit: "kg", target_price: "", specification: "", file: null };
const PREFS_KEY = "usecta_buyer_prefs"; // last payment terms + documents, to save typing next time

export default function NewRequest() {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([{ ...EMPTY_LINE }]);
  const [docs, setDocs] = useState<string[]>(["COA", "MSDS"]);
  const [docsOther, setDocsOther] = useState("");
  const [terms, setTerms] = useState("LC_SIGHT");
  const [termsOther, setTermsOther] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listFile, setListFile] = useState<File | null>(null); // attached to the request too
  const [listMsg, setListMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [reading, setReading] = useState(false);
  const listInput = useRef<HTMLInputElement>(null);

  async function readList(file: File) {
    setReading(true);
    setListMsg(null);
    try {
      const parsed = await buyerApi.parseItems(file);
      const fromFile: Line[] = parsed.items.map((i) => ({
        item_name: i.item_name,
        quantity: i.quantity == null ? "" : String(i.quantity),
        unit: i.unit && UNITS.includes(i.unit) ? i.unit : "kg",
        target_price: i.target_price == null ? "" : String(i.target_price),
        specification: i.specification ?? "",
        file: null,
      }));
      // Replace the empty starting row; otherwise add to what is already typed.
      const typed = lines.filter((l) => l.item_name.trim());
      setLines([...typed, ...fromFile]);
      setListFile(file);
      setListMsg({
        ok: true,
        text: `Added ${fromFile.length} item${fromFile.length === 1 ? "" : "s"} from ${file.name}. Please check them before sending.` +
          (parsed.warnings.length ? ` ${parsed.warnings.join(" ")}` : ""),
      });
    } catch (e) {
      setListMsg({ ok: false, text: e instanceof Error ? e.message : "Could not read the file" });
    } finally {
      setReading(false);
    }
  }

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
      if (p?.docs) setDocs(p.docs);
      if (p?.terms) setTerms(p.terms);
    } catch {
      /* no saved choices */
    }
  }, []);

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await buyerApi.create({
        items: lines.map((l) => ({
          item_name: l.item_name.trim(),
          quantity: Number(l.quantity),
          unit: l.unit,
          target_price: l.target_price.trim() ? Number(l.target_price) : null,
          specification: l.specification.trim() || null,
        })),
        payment_terms: terms || null,
        payment_terms_other: terms === "OTHER" ? termsOther.trim() || null : null,
        documents_required: docs,
        documents_other: docs.includes("OTHER") ? docsOther.trim() || null : null,
        notes: notes.trim() || null,
      });
      // Attach the specification files to their items (same order as sent), and the uploaded list.
      for (const [i, l] of lines.entries()) {
        if (l.file) await buyerApi.uploadSpec(created.id, l.file, created.items[i]?.id);
      }
      if (listFile) await buyerApi.uploadSpec(created.id, listFile);
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify({ docs, terms }));
      } catch {
        /* private mode */
      }
      router.push(`/buyer/requests/${created.id}?sent=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the request");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-primary">New request</h1>
        <p className="text-sm text-muted">Tell us what you need. Prices are in USD.</p>
      </div>

      <div className="card p-4 flex flex-wrap items-center justify-between gap-3 border-dashed">
        <div className="text-sm">
          <div className="text-primary">Have a list already?</div>
          <div className="text-xs text-muted">Upload it (Excel, CSV, Word or PDF) and we&apos;ll fill in the items for you.</div>
        </div>
        <button type="button" className="btn-ghost" disabled={reading} onClick={() => listInput.current?.click()}>
          <FileSpreadsheet size={15} /> {reading ? "Reading…" : "Upload a list"}
        </button>
        <input ref={listInput} type="file" className="hidden" accept=".xlsx,.xls,.csv,.docx,.pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) readList(f);
            e.target.value = "";
          }} />
        {listMsg && <p className={`w-full text-sm ${listMsg.ok ? "text-success" : "text-danger"}`}>{listMsg.text}</p>}
      </div>

      <div className="space-y-3">
        {lines.map((l, i) => (
          <ItemLine key={i} n={i + 1} line={l} onChange={(p) => setLine(i, p)}
            onRemove={lines.length > 1 ? () => setLines(lines.filter((_, j) => j !== i)) : undefined} />
        ))}
        <button type="button" className="btn-ghost" onClick={() => setLines([...lines, { ...EMPTY_LINE }])}>
          <Plus size={15} /> Add another item
        </button>
      </div>

      <div className="card p-5 space-y-3">
        <div className="label">Documents you need</div>
        <div className="grid sm:grid-cols-2 gap-2">
          {DOC_TYPES.map((d) => (
            <label key={d.key} className="flex items-center gap-2 text-sm text-primary">
              <input type="checkbox" checked={docs.includes(d.key)}
                onChange={(e) => setDocs(e.target.checked ? [...docs, d.key] : docs.filter((x) => x !== d.key))} />
              {d.label}
            </label>
          ))}
        </div>
        {docs.includes("OTHER") && (
          <input className="input" placeholder="Which other documents?" value={docsOther} maxLength={500}
            onChange={(e) => setDocsOther(e.target.value)} />
        )}
      </div>

      <div className="card p-5 grid sm:grid-cols-2 gap-4">
        <div>
          <label className="label">Payment terms</label>
          <select className="input" value={terms} onChange={(e) => setTerms(e.target.value)}>
            {PAYMENT_TERMS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          {terms === "OTHER" && (
            <input className="input mt-2" placeholder="Your payment terms" value={termsOther} maxLength={300}
              onChange={(e) => setTermsOther(e.target.value)} />
          )}
        </div>
        <div>
          <label className="label">Anything else? (optional)</label>
          <textarea className="input" rows={3} value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. delivery place, required by date" />
        </div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary" disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
    </form>
  );
}

function ItemLine({ n, line: l, onChange, onRemove }: {
  n: number;
  line: Line;
  onChange: (p: Partial<Line>) => void;
  onRemove?: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted mono">Item {n}</span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-muted hover:text-danger" title="Remove item">
            <Trash2 size={15} />
          </button>
        )}
      </div>
      <div>
        <label className="label">Item *</label>
        <input className="input" value={l.item_name} onChange={(e) => onChange({ item_name: e.target.value })}
          placeholder="e.g. Paracetamol BP" required maxLength={500} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label className="label">Quantity *</label>
          <div className="flex gap-1">
            <input className="input mono" type="number" min="0" step="any" value={l.quantity} required
              onChange={(e) => onChange({ quantity: e.target.value })} />
            <select className="input !w-20 !px-1" value={l.unit} onChange={(e) => onChange({ unit: e.target.value })}>
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="label">Target price (optional)</label>
          <input className="input mono" type="number" min="0" step="any" value={l.target_price}
            onChange={(e) => onChange({ target_price: e.target.value })} placeholder={`USD / ${l.unit}`} />
        </div>
      </div>
      <div>
        <label className="label">Specification (optional)</label>
        <textarea className="input" rows={2} value={l.specification} maxLength={4000}
          onChange={(e) => onChange({ specification: e.target.value })} placeholder="Grade, pharmacopoeia, packing…" />
        <div className="mt-2 flex items-center gap-2 text-xs">
          <button type="button" className="text-accent hover:underline inline-flex items-center gap-1"
            onClick={() => file.current?.click()}>
            <Paperclip size={13} /> {l.file ? "Change file" : "Attach a specification file"}
          </button>
          {l.file && (
            <>
              <span className="text-muted truncate">{l.file.name}</span>
              <button type="button" className="text-muted hover:text-danger" onClick={() => onChange({ file: null })}>
                <Trash2 size={12} />
              </button>
            </>
          )}
          <input ref={file} type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.docx"
            onChange={(e) => {
              onChange({ file: e.target.files?.[0] ?? null });
              e.target.value = "";
            }} />
        </div>
      </div>
    </div>
  );
}
