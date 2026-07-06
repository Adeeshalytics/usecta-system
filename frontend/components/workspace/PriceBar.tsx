import { cn } from "@/lib/utils";

const FILL: Record<string, string> = {
  green: "bg-success",
  amber: "bg-warning",
  red: "bg-danger",
  no_history: "bg-muted",
};

/**
 * Horizontal bar visualising a price relative to the historical lowest.
 * A dashed marker shows where the historical lowest sits on the same scale,
 * so you can read "how far above the benchmark" without the numbers.
 */
export default function PriceBar({
  price,
  lowest,
  status,
}: {
  price: number | null;
  lowest: number | null;
  status: string;
}) {
  if (price == null) return <span className="text-muted text-xs">—</span>;

  const scale = Math.max(price, lowest ?? 0) * 1.15 || 1;
  const fillPct = Math.min(100, (price / scale) * 100);
  const markerPct = lowest ? Math.min(100, (lowest / scale) * 100) : null;

  return (
    <div className="relative h-2 w-full rounded-full bg-border/60 overflow-hidden">
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full", FILL[status] ?? FILL.no_history)}
        style={{ width: `${fillPct}%` }}
      />
      {markerPct != null && (
        <div
          className="absolute inset-y-0 w-0.5 bg-primary/80"
          style={{ left: `${markerPct}%` }}
          title="Historical lowest"
        />
      )}
    </div>
  );
}
