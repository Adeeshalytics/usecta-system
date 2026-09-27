"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { api } from "@/lib/api";
import type { ImportResponse, ParseResponse } from "@/lib/types";
import ExcelUploader from "@/components/upload/ExcelUploader";
import ColumnMapper from "@/components/upload/ColumnMapper";

type Step = 1 | 2 | 3 | 4;

export default function UploadHistoricalPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [step, setStep] = useState<Step>(1);
  const [parsed, setParsed] = useState<ParseResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [defaultCurrency, setDefaultCurrency] = useState("USD");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResponse | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.parseHistorical(id, file);
      setParsed(res);
      setMapping(res.detected_mapping);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse file");
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.importHistorical(id, {
        mapping,
        rows: parsed.rows,
        default_currency: defaultCurrency,
      });
      setResult(res);
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  const mappedHeaders = Object.values(mapping);
  const canImport = mapping.item_name && mapping.unit_price;

  return (
    <div className="max-w-4xl space-y-5">
      <Link
        href={`/tenders/${id}`}
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to tender
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-primary">
          Upload Historical Prices
        </h1>
        <p className="text-sm text-muted">
          Import a past-tender Excel sheet of local agent prices.
        </p>
      </div>

      <Steps step={step} />

      {error && (
        <div className="card p-4 text-sm text-danger border-danger/40">
          {error}
        </div>
      )}

      {step === 1 && (
        <ExcelUploader onFile={handleFile} />
      )}
      {busy && step === 1 && (
        <div className="text-sm text-muted">Parsing…</div>
      )}

      {step === 2 && parsed && (
        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="text-sm font-medium text-primary mb-4">
              Map columns ({parsed.row_count} rows detected)
            </h2>
            <ColumnMapper
              headers={parsed.headers}
              mapping={mapping}
              onChange={setMapping}
            />
            <div className="mt-4 flex items-center gap-3">
              <label className="label mb-0">Default currency</label>
              <select
                className="input max-w-[120px]"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
              >
                {["USD", "EUR", "INR", "LKR"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <span className="text-[11px] text-muted">
                Used when a row has no currency column.
              </span>
            </div>
          </div>
          <div className="flex gap-3">
            <button
              className="btn-primary"
              disabled={!canImport}
              onClick={() => setStep(3)}
            >
              Review →
            </button>
            <button className="btn-ghost" onClick={() => setStep(1)}>
              Back
            </button>
          </div>
          {!canImport && (
            <p className="text-[11px] text-warning">
              Item Name and Unit Price must be mapped to continue.
            </p>
          )}
        </div>
      )}

      {step === 3 && parsed && (
        <div className="space-y-4">
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted text-xs uppercase tracking-wide">
                  {mappedHeaders.map((h) => (
                    <th key={h} className="px-4 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 15).map((row, i) => (
                  <tr key={i} className="border-t border-border">
                    {mappedHeaders.map((h) => (
                      <td key={h} className="px-4 py-2 text-primary">
                        {String(row[h] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted">
            Showing first 15 of {parsed.row_count} rows. On import, items and
            traders are auto-matched (rapidfuzz) or created, prices converted to
            LKR, and duplicates skipped.
          </p>
          <div className="flex gap-3">
            <button className="btn-primary" onClick={doImport} disabled={busy}>
              {busy ? "Importing…" : `Import ${parsed.row_count} rows`}
            </button>
            <button className="btn-ghost" onClick={() => setStep(2)}>
              Back
            </button>
          </div>
        </div>
      )}

      {step === 4 && result && (
        <div className="card p-6 space-y-4">
          <div className="flex items-center gap-2 text-success">
            <Check size={20} /> <span className="font-medium">Import complete</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Stat label="Imported" value={result.imported} />
            <Stat label="Items matched" value={result.items_matched} />
            <Stat label="Items created" value={result.items_created} />
            <Stat label="Duplicates skipped" value={result.skipped_duplicates} />
            <Stat label="Unmatched rows" value={result.unmatched_rows} />
          </div>
          <div className="flex gap-3 pt-2">
            <Link href={`/tenders/${id}`} className="btn-primary">
              Back to tender
            </Link>
            <button
              className="btn-ghost"
              onClick={() => {
                setStep(1);
                setParsed(null);
                setResult(null);
              }}
            >
              Upload another
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Steps({ step }: { step: number }) {
  const labels = ["Upload", "Map Columns", "Review", "Done"];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {labels.map((l, i) => {
        const n = i + 1;
        const active = step === n;
        const done = step > n;
        return (
          <div key={l} className="flex items-center gap-2">
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs mono ${
                active
                  ? "bg-accent text-white"
                  : done
                  ? "bg-success text-white"
                  : "bg-border text-muted"
              }`}
            >
              {done ? <Check size={12} /> : n}
            </div>
            <span
              className={`text-xs ${active ? "text-primary" : "text-muted"}`}
            >
              {l}
            </span>
            {n < labels.length && <span className="text-border">—</span>}
          </div>
        );
      })}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="card p-3">
      <div className="text-xl font-semibold text-primary mono">{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  );
}
