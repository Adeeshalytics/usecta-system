import { cn } from "@/lib/utils";

const MAP: Record<string, { dot: string; label: string; text: string }> = {
  green: { dot: "bg-success", label: "Competitive", text: "text-success" },
  amber: { dot: "bg-warning", label: "Within 10%", text: "text-warning" },
  red: { dot: "bg-danger", label: "Above market", text: "text-danger" },
  no_history: { dot: "bg-muted", label: "No history", text: "text-muted" },
};

export default function TrafficLight({
  status,
  showLabel = false,
}: {
  status: string;
  showLabel?: boolean;
}) {
  const cfg = MAP[status] ?? MAP.no_history;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("w-2.5 h-2.5 rounded-full", cfg.dot)} />
      {showLabel && (
        <span className={cn("text-[11px]", cfg.text)}>{cfg.label}</span>
      )}
    </span>
  );
}
