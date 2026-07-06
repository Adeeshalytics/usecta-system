import { cn } from "@/lib/utils";

const STYLES: Record<string, string> = {
  active: "bg-accent/15 text-accent",
  closed: "bg-muted/15 text-muted",
  awarded: "bg-success/15 text-success",
  cancelled: "bg-danger/15 text-danger",
  submitted: "bg-warning/15 text-warning",
  returned: "bg-muted/15 text-muted",
  forfeited: "bg-danger/15 text-danger",
};

export default function StatusBadge({ status }: { status: string }) {
  const style = STYLES[status] ?? "bg-muted/15 text-muted";
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium capitalize",
        style
      )}
    >
      {status}
    </span>
  );
}
