"use client";

const FIELDS: { key: string; label: string; required?: boolean }[] = [
  { key: "item_name", label: "Item Name", required: true },
  { key: "quantity", label: "Quantity" },
  { key: "unit", label: "Unit" },
  { key: "standard", label: "Standard" },
  { key: "local_agent", label: "Local Agent" },
  { key: "manufacturer", label: "Manufacturer" },
  { key: "trader", label: "Supplier / Trader" },
  { key: "unit_price", label: "Unit Price", required: true },
  { key: "currency", label: "Currency" },
];

export default function ColumnMapper({
  headers,
  mapping,
  onChange,
}: {
  headers: string[];
  mapping: Record<string, string>;
  onChange: (mapping: Record<string, string>) => void;
}) {
  function set(field: string, header: string) {
    const next = { ...mapping };
    if (header) next[field] = header;
    else delete next[field];
    onChange(next);
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {FIELDS.map((f) => (
        <div key={f.key} className="flex items-center gap-3">
          <div className="w-40 shrink-0">
            <div className="text-sm text-primary">
              {f.label}
              {f.required && <span className="text-danger"> *</span>}
            </div>
          </div>
          <select
            className="input"
            value={mapping[f.key] ?? ""}
            onChange={(e) => set(f.key, e.target.value)}
          >
            <option value="">— Not mapped —</option>
            {headers.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}
