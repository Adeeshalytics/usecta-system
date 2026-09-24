/** Date/time formatting for portal pages. The API sends timestamps with an
 *  explicit offset; everything is shown in Sri Lanka time for every viewer. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  });
}

export function formatQty(q: number | null, unit: string | null): string {
  if (q == null) return "—";
  return `${q.toLocaleString("en-US")} ${unit ?? ""}`.trim();
}

export function formatPrice(price: number | null, currency: string | null): string {
  if (price == null) return "—";
  return `${currency ?? ""} ${price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })}`.trim();
}

export function formatSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return "<1 KB";
  return bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
