"use client";

import { useState } from "react";
import { tradeApi, type ImportSummary } from "@/lib/trade";

export default function ImportPanel({ onPublish }: { onPublish: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [summary, setSummary] = useState<ImportSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [inputVersion, setInputVersion] = useState(0);

  async function preview() {
    setBusy(true);
    setSummary(null);
    setError("");
    setNotice("");
    try {
      setSummary(await tradeApi.preview(files));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview the workbooks");
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setBusy(true);
    setError("");
    try {
      const { published } = await tradeApi.publish(files);
      setNotice(published === 0 ? "These workbooks are already published." :
        `${published} workbook${published === 1 ? "" : "s"} published.`);
      setFiles([]);
      setSummary(null);
      setInputVersion((value) => value + 1);
      onPublish();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish the workbooks");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5 space-y-4" aria-labelledby="trade-import-title">
      <div>
        <h2 id="trade-import-title" className="text-sm font-semibold">Import shipment workbooks</h2>
        <p className="text-sm text-muted mt-1">Choose one or more .xlsx files and review them before publishing.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          key={inputVersion}
          aria-label="Shipment workbooks"
          type="file"
          accept=".xlsx"
          multiple
          disabled={busy}
          className="input w-full sm:max-w-md"
          onChange={(event) => {
            setFiles(Array.from(event.target.files ?? []));
            setSummary(null);
            setError("");
            setNotice("");
          }}
        />
        <button type="button" className="btn-ghost disabled:opacity-50" disabled={busy || !files.length} onClick={preview}>
          Preview import
        </button>
        {summary && (
          <button
            type="button"
            className="btn-primary disabled:opacity-50"
            disabled={busy || summary.some((file) => file.issue_count > 0) || summary.every((file) => file.already_imported)}
            onClick={publish}
          >
            Publish workbooks
          </button>
        )}
        {busy && <span className="text-sm text-muted" role="status">Reading workbooks…</span>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="text-sm text-success">{notice}</p>}
      {summary && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-xs text-muted">
            Matching rows across workbooks share a record and retain all source references. Identical rows within a workbook are kept.
          </p>
          {summary.map((file, index) => (
            <div key={index} className="rounded-md border p-3 text-sm">
              <p className="font-medium break-words">{file.filename}</p>
              <p className="text-muted text-xs mt-1">
                {file.valid_rows} valid rows · {file.overlap} matching rows · {file.identical_rows} identical repeats within file
                {file.already_imported && " · File already included"}
              </p>
              {file.issue_count > 0 && (
                <div className="text-xs text-danger mt-2">
                  <p>{file.issue_count} validation issues{file.issue_count > file.issues.length && " (first 25 shown)"}</p>
                  <ul className="list-disc pl-4">
                    {file.issues.map((issue) => <li key={issue}>{issue}</li>)}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
