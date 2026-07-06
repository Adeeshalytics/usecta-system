"use client";

import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";

export default function ExcelUploader({
  onFile,
  accept = ".xlsx,.xls",
  hint = "Excel file (.xlsx, .xls)",
}: {
  onFile: (file: File) => void;
  accept?: string;
  hint?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      onClick={() => ref.current?.click()}
      className={`card p-12 flex flex-col items-center justify-center text-center cursor-pointer border-dashed transition-colors ${
        dragging ? "border-accent bg-accent/5" : "hover:border-accent/60"
      }`}
    >
      <UploadCloud size={32} className="text-muted mb-3" />
      <div className="text-primary font-medium">Drop your file here</div>
      <div className="text-sm text-muted mt-1">or click to browse — {hint}</div>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
        }}
      />
    </div>
  );
}
