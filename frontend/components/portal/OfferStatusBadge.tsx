import { OFFER_STATUS_LABEL, type OfferStatus } from "@/lib/portal";
import { cn } from "@/lib/utils";

const STYLE: Record<OfferStatus, string> = {
  draft: "bg-muted/15 text-muted",
  submitted: "bg-accent/15 text-accent",
  changes_requested: "bg-warning/15 text-warning",
  accepted: "bg-success/15 text-success",
  rejected: "bg-danger/15 text-danger",
  documents_submitted: "bg-accent/15 text-accent",
  complete: "bg-success/25 text-success",
};

export default function OfferStatusBadge({ status }: { status: OfferStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap",
        STYLE[status]
      )}
    >
      {OFFER_STATUS_LABEL[status]}
    </span>
  );
}
