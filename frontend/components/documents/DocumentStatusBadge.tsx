import { cn } from "@/lib/utils";

export const DOC_STATUS_STYLE: Record<string, string> = {
  not_requested: "bg-border/40 text-muted",
  requested: "bg-warning/15 text-warning",
  received: "bg-accent/15 text-accent",
  verified: "bg-success/15 text-success",
  expired: "bg-danger/15 text-danger",
};

const LABEL: Record<string, string> = {
  not_requested: "—",
  requested: "Req",
  received: "Rec",
  verified: "✓",
  expired: "Exp",
};

export default function DocumentStatusBadge({
  status,
  onClick,
  hasFile,
}: {
  status: string;
  onClick?: () => void;
  hasFile?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full h-8 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-opacity hover:opacity-80",
        DOC_STATUS_STYLE[status] ?? DOC_STATUS_STYLE.not_requested
      )}
      title={status}
    >
      {LABEL[status] ?? status}
      {hasFile && <span className="text-[9px]">📎</span>}
    </button>
  );
}
