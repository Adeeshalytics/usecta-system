import { formatMoney } from "@/lib/utils";

/** Quoted price in its original currency: the L/C price, with the TT price in
 *  small brackets when one was quoted separately. */
export default function QuotedPrice({
  price,
  ttPrice,
  currency,
}: {
  price: number | null;
  ttPrice?: number | null;
  currency: string | null;
}) {
  if (price == null) return <>—</>;
  return (
    <>
      {formatMoney(price, currency ?? "")}
      {ttPrice != null && (
        <span className="ml-1 text-[10px] text-muted">
          (TT {formatMoney(ttPrice, currency ?? "")})
        </span>
      )}
    </>
  );
}
