import { daysUntil } from "@/lib/utils";
import { cn } from "@/lib/utils";

export default function CountdownBadge({
  date,
}: {
  date: string | null | undefined;
}) {
  const days = daysUntil(date);
  if (days === null) return <span className="text-muted text-xs">No date</span>;

  let style = "bg-success/15 text-success";
  let label = `${days} days left`;
  if (days < 0) {
    style = "bg-muted/15 text-muted";
    label = "Closed";
  } else if (days === 0) {
    style = "bg-danger/15 text-danger";
    label = "Today";
  } else if (days <= 3) {
    style = "bg-danger/15 text-danger";
  } else if (days <= 7) {
    style = "bg-warning/15 text-warning";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium mono",
        style
      )}
    >
      {label}
    </span>
  );
}
