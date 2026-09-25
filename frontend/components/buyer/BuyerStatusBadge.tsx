import type { RequestStatus } from "@/lib/buyer";
import { cn } from "@/lib/utils";

const STYLE: Record<RequestStatus, string> = {
  new: "bg-accent/15 text-accent",
  quoted: "bg-warning/15 text-warning",
  accepted: "bg-success/15 text-success",
  closed: "bg-muted/15 text-muted",
};

export default function BuyerStatusBadge({ status, label }: { status: RequestStatus; label: string }) {
  return (
    <span className={cn("inline-flex px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap", STYLE[status])}>
      {label}
    </span>
  );
}
