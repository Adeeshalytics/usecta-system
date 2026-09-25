import { Check, ChevronDown, X } from "lucide-react";
import type { OfferStatus } from "@/lib/portal";
import { cn } from "@/lib/utils";

const STEPS = ["Quotation", "USECTA review", "Documents", "Document check", "Complete"];

type Tone = "current" | "action" | "stopped";

/** Where an offer is: the step it is on (STEPS.length = all done) and how. */
function position(status: OfferStatus, actionNeeded: boolean): { step: number; tone: Tone } {
  switch (status) {
    case "draft":
      return { step: 0, tone: "current" };
    case "submitted":
      return { step: 1, tone: "current" };
    case "changes_requested":
      return { step: 1, tone: "action" };
    case "rejected":
      return { step: 1, tone: "stopped" };
    case "accepted":
      return { step: 2, tone: actionNeeded ? "action" : "current" };
    case "documents_submitted":
      return { step: 3, tone: "current" };
    case "complete":
      return { step: STEPS.length, tone: "current" };
  }
}

const CURRENT: Record<Tone, string> = {
  current: "bg-success border-success text-white",
  action: "bg-warning border-warning text-white",
  stopped: "bg-danger border-danger text-white",
};

/**
 * Step-by-step progress of one offer, from quotation to completion.
 * actionNeeded: the supplier has something to fix in the documents stage
 * (a replacement was requested), shown in amber.
 */
export default function OfferProgress({
  status,
  actionNeeded = false,
  size = "md",
  className,
}: {
  status: OfferStatus;
  actionNeeded?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const { step, tone } = position(status, actionNeeded);
  const sm = size === "sm";
  const dot = sm ? "h-5 w-5 text-[10px]" : "h-7 w-7 text-xs";

  return (
    <ol
      className={cn("grid grid-cols-5", className)}
      aria-label={`Offer progress: ${step < STEPS.length ? STEPS[step] : "complete"}`}
    >
      {STEPS.map((label, i) => {
        const done = i < step;
        const current = i === step;
        return (
          <li key={label} className="relative flex flex-col items-center text-center min-w-0"
            aria-current={current ? "step" : undefined}>
            <ChevronDown size={sm ? 12 : 14}
              className={cn("text-muted mb-0.5", current ? "visible" : "invisible")} />
            {i < STEPS.length - 1 && (
              // Line to the next step, drawn behind the circles.
              <span
                className={cn(
                  "absolute left-1/2 w-full h-0.5",
                  sm ? "top-[calc(12px+2px+10px-1px)]" : "top-[calc(14px+2px+14px-1px)]",
                  done ? "bg-success" : "bg-border"
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 flex items-center justify-center rounded-full border-2 font-medium",
                dot,
                done
                  ? "bg-success border-success text-white"
                  : current
                  ? CURRENT[tone]
                  : "bg-surface border-border text-muted"
              )}
            >
              {done ? (
                <Check size={sm ? 11 : 14} strokeWidth={3} />
              ) : current && tone === "stopped" ? (
                <X size={sm ? 11 : 14} strokeWidth={3} />
              ) : (
                i + 1
              )}
            </span>
            <span
              className={cn(
                "mt-1 leading-tight px-0.5",
                sm ? "text-[10px]" : "text-[11px] sm:text-xs",
                current
                  ? tone === "action"
                    ? "text-warning font-medium"
                    : tone === "stopped"
                    ? "text-danger font-medium"
                    : "text-primary font-medium"
                  : done
                  ? "text-primary"
                  : "text-muted"
              )}
            >
              {current && tone === "action" ? (i === 1 ? "Changes requested" : "Action needed")
                : current && tone === "stopped" ? "Not accepted"
                : label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
