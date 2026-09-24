import type { CompanyType } from "@/lib/types";

export const COMPANY_TYPE_LABEL: Record<CompanyType, string> = {
  trader: "Trader",
  manufacturer: "Manufacturer",
  agent: "Local Agent",
};

const STYLE: Record<CompanyType, string> = {
  trader: "bg-accent/15 text-accent",
  manufacturer: "bg-warning/15 text-warning",
  agent: "bg-success/15 text-success",
};

export default function CompanyTypeBadge({ type }: { type: CompanyType }) {
  return (
    <span className={`px-2 py-0.5 rounded text-[11px] ${STYLE[type]}`}>
      {COMPANY_TYPE_LABEL[type]}
    </span>
  );
}
