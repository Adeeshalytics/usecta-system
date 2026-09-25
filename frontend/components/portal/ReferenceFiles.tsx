"use client";

import { useRef, useState } from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import type { ReferenceDoc } from "@/lib/portal";
import { formatDateTime, formatSize } from "./format";

export const REFERENCE_ACCEPT = ".pdf,.docx,.jpg,.jpeg,.png";

/** Staff: upload form (title + file, optional extra field) for reference files. */
export function ReferenceUpload({
  onUpload,
  titlePlaceholder,
  title,
  onTitleChange,
  children,
}: {
  onUpload: (title: string, file: File) => Promise<void>;
  titlePlaceholder: string;
  /** Controlled title (optional), e.g. filled in from a document type. */
  title?: string;
  onTitleChange?: (v: string) => void;
  children?: React.ReactNode;
}) {
  const [ownTitle, setOwnTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const value = title ?? ownTitle;
  const setValue = onTitleChange ?? setOwnTitle;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onUpload(value.trim(), file);
      setValue("");
      setFile(null);
      if (input.current) input.current.value = "";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className={children ? "grid md:grid-cols-[auto_1fr] gap-3 items-end" : "max-w-xl"}>
        {children}
        <div>
          <label className="label">Title shown to suppliers *</label>
          <input className="input" value={value} maxLength={300} onChange={(e) => setValue(e.target.value)}
            placeholder={titlePlaceholder} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept={REFERENCE_ACCEPT} className="text-sm text-muted file:mr-3 file:rounded-md file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-sm file:text-primary file:cursor-pointer"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <button className="btn-primary" disabled={busy || !file || !value.trim()}>
          <Upload size={15} /> {busy ? "Uploading…" : "Upload"}
        </button>
        <span className="text-xs text-muted">PDF or Word (.docx), also JPG/PNG · up to 20 MB</span>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </form>
  );
}

/** Staff: list of reference files with open + delete. */
export function ReferenceList({
  files,
  onOpen,
  onDelete,
  empty,
  showType = false,
}: {
  files: ReferenceDoc[];
  onOpen: (r: ReferenceDoc) => void;
  onDelete: (r: ReferenceDoc) => Promise<void>;
  empty: string;
  showType?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (files.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-border border border-border rounded-md">
      {files.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
          <FileText size={16} className="text-muted shrink-0" />
          <div className="min-w-0 flex-1">
            {showType && (
              <div className="text-[11px] text-muted uppercase tracking-wide">{r.doc_label ?? "General"}</div>
            )}
            <div className="text-primary">{r.title}</div>
            <button className="text-xs text-accent hover:underline truncate" onClick={() => onOpen(r)}>
              {r.original_name ?? "file"}
            </button>
          </div>
          <span className="text-xs text-muted shrink-0">
            {formatSize(r.size_bytes)} · {formatDateTime(r.uploaded_at)}
          </span>
          <button
            className="text-muted hover:text-danger disabled:opacity-50"
            title="Delete"
            disabled={busy !== null}
            onClick={async () => {
              if (!confirm(`Delete "${r.title}"? Suppliers will no longer see it.`)) return;
              setBusy(r.id);
              try {
                await onDelete(r);
              } finally {
                setBusy(null);
              }
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
