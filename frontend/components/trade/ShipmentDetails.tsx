"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Shipment } from "@/lib/trade";

export default function ShipmentDetails({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const fields = [
    ["Date", shipment.date],
    ["HS code", shipment.hs_code],
    ["Buyer", shipment.buyer],
    ["Supplier", shipment.supplier],
    ["Country of origin", shipment.origin],
    ["Shipment mode", shipment.mode],
    ["Vessel or flight", shipment.vessel],
    ["Quantity", [shipment.quantity, shipment.unit].filter(Boolean).join(" ")],
    ["Unit rate (USD)", shipment.rate_usd],
    ["Standard quantity", [shipment.std_quantity, shipment.std_unit].filter(Boolean).join(" ")],
    ["Standard unit rate (USD)", shipment.std_rate_usd],
    [shipment.value_basis === "CIF" ? "CIF value (USD)" : "Reported value (USD)", shipment.value_usd],
    shipment.value_basis === "CIF" ? ["CIF value (LKR)", shipment.cif_lkr] : ["FOB value (LKR)", shipment.fob_lkr],
    ["Value in source currency", [shipment.value_fc, shipment.currency].filter(Boolean).join(" ")],
    ["Net weight", shipment.net_weight],
    ["Gross weight", shipment.gross_weight],
    ["Buyer address", shipment.buyer_address],
    ["Supplier address", shipment.supplier_address],
  ];

  return (
    <dialog
      ref={dialog}
      aria-labelledby="shipment-title"
      onClose={onClose}
      className="card m-auto w-11/12 max-w-2xl max-h-[85vh] overflow-y-auto text-primary backdrop:bg-black/60"
    >
      <div className="flex items-center justify-between gap-4 p-5 border-b">
        <h2 id="shipment-title" className="font-semibold">Shipment details</h2>
        <button type="button" className="btn-ghost p-2" aria-label="Close shipment details" onClick={() => dialog.current?.close()}>
          <X size={17} />
        </button>
      </div>
      <div className="p-5 space-y-5 text-sm">
        <div>
          <h3 className="label">Original product description</h3>
          <p className="break-words">{shipment.product}</p>
          {shipment.hs_description && <p className="text-xs text-muted mt-2">{shipment.hs_description}</p>}
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt className="label">{label}</dt>
              <dd className="break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        <div className="border-t pt-4">
          <h3 className="label">Source workbooks</h3>
          <ul className="list-disc pl-4">
            {shipment.sources.map((source, index) => (
              <li key={index} className="break-words">{source.filename} · row {source.row}</li>
            ))}
          </ul>
        </div>
      </div>
    </dialog>
  );
}
