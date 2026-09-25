import { cn } from "@/lib/utils";

/** Internal only: suppliers never see the tender type. */
export type TenderType = "spmc" | "private";

/** A reference like SPMC/03/2026 is an SPMC tender; anything else private. */
export const guessTenderType = (reference: string): TenderType =>
  reference.trim().toUpperCase().startsWith("SPMC") ? "spmc" : "private";

export function TenderTypeTag({ type, className }: { type: TenderType | undefined; className?: string }) {
  const spmc = (type ?? "spmc") === "spmc";
  return (
    <span className={cn("inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium uppercase tracking-wide",
      spmc ? "bg-accent/15 text-accent" : "bg-muted/20 text-muted", className)}>
      {spmc ? "SPMC" : "Private"}
    </span>
  );
}

/** Tender type + (for private tenders) the client's name, stored as the authority. */
export function TenderTypeFields({
  type,
  client,
  onType,
  onClient,
}: {
  type: TenderType;
  client: string;
  onType: (t: TenderType) => void;
  onClient: (v: string) => void;
}) {
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div>
        <label className="label">Tender type</label>
        <select className="input" value={type} onChange={(e) => onType(e.target.value as TenderType)}>
          <option value="spmc">SPMC tender</option>
          <option value="private">Private requirement</option>
        </select>
        <p className="text-[11px] text-muted mt-1">
          {type === "spmc"
            ? "Supplier Approval Questionnaire, bid bonds and SPMC price history apply."
            : "No SAQ, bid bonds or historical upload. You choose any documents to ask for."}
          {" "}Suppliers don&apos;t see this.
        </p>
      </div>
      {type === "private" && (
        <div>
          <label className="label">Client</label>
          <input className="input" value={client} onChange={(e) => onClient(e.target.value)}
            placeholder="e.g. hospital or company name" maxLength={100} />
        </div>
      )}
    </div>
  );
}
