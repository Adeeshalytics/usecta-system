"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { api } from "@/lib/api";
import type {
  AssociatedCompany,
  CompanyDetail,
  CompanyHistoryRow,
  CompanyRef,
  CompanyType,
} from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/utils";
import { useCurrency } from "@/lib/currency";
import CompanyTypeBadge, {
  COMPANY_TYPE_LABEL,
} from "@/components/companies/CompanyTypeBadge";

function Stat({
  value,
  label,
  tone = "text-primary",
}: {
  value: string | number;
  label: string;
  tone?: string;
}) {
  return (
    <div className="card p-5">
      <div className={`text-2xl font-semibold mono ${tone}`}>{value}</div>
      <div className="text-xs text-muted mt-1">{label}</div>
    </div>
  );
}

function CompanyLink({
  type,
  company,
  selfId,
}: {
  type: CompanyType;
  company: CompanyRef | null;
  selfId: string;
}) {
  if (!company) return <span className="text-muted">—</span>;
  if (company.id === selfId)
    return <span className="text-primary">{company.name}</span>;
  return (
    <Link
      href={`/companies/${type}/${company.id}`}
      className="text-accent hover:underline"
    >
      {company.name}
    </Link>
  );
}

function AssociatedGroup({
  title,
  type,
  rows,
}: {
  title: string;
  type: CompanyType;
  rows: AssociatedCompany[];
}) {
  return (
    <div>
      <div className="label">
        {title} ({rows.length})
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">None recorded.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {rows.map((c) => (
            <Link
              key={c.id}
              href={`/companies/${type}/${c.id}`}
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-border/50 text-sm text-primary hover:bg-border"
            >
              {c.name}
              <span className="text-[10px] text-muted mono">×{c.count}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function DiffCell({ pct }: { pct: number | null }) {
  if (pct == null) return <>—</>;
  const tone =
    pct <= 0 ? "text-success" : pct <= 10 ? "text-warning" : "text-danger";
  return (
    <span className={tone}>
      {pct > 0 ? "+" : ""}
      {pct}%
    </span>
  );
}

export default function CompanyDetailPage() {
  const { type, id } = useParams() as { type: CompanyType; id: string };
  const { money, ccy } = useCurrency();
  const [c, setC] = useState<CompanyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [tender, setTender] = useState("");

  useEffect(() => {
    setLoading(true);
    api
      .getCompany(type, id)
      .then(setC)
      .catch(() => setC(null))
      .finally(() => setLoading(false));
  }, [type, id]);

  const tenders = useMemo(
    () =>
      Array.from(
        new Set((c?.history ?? []).map((r) => r.tender_reference ?? "—"))
      ),
    [c]
  );
  const rows: CompanyHistoryRow[] = useMemo(
    () =>
      (c?.history ?? []).filter(
        (r) => !tender || (r.tender_reference ?? "—") === tender
      ),
    [c, tender]
  );

  const showQty = rows.some((r) => r.quantity != null);

  if (loading) return <div className="text-sm text-muted">Loading…</div>;
  if (!c) return <div className="text-sm text-danger">Company not found.</div>;

  const gmpColor =
    c.gmp_status === "valid"
      ? "text-success"
      : c.gmp_status === "expired"
      ? "text-danger"
      : "text-muted";

  return (
    <div className="space-y-6">
      <Link
        href={`/companies?type=${c.type}`}
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to companies
      </Link>

      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-primary">{c.name}</h1>
          <CompanyTypeBadge type={c.type} />
        </div>
        <p className="text-sm text-muted mt-1">
          {c.type === "trader" && c.contact_person
            ? `${c.contact_person} · `
            : ""}
          {c.country ?? "—"}
        </p>
        {c.type === "trader" && (
          <div className="flex gap-3 mt-2 text-sm">
            {c.email && (
              <a href={`mailto:${c.email}`} className="text-accent">
                {c.email}
              </a>
            )}
            {c.phone && <span className="text-muted mono">{c.phone}</span>}
            {c.whatsapp && (
              <a
                href={`https://wa.me/${c.whatsapp.replace(/[^0-9]/g, "")}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-success"
              >
                <MessageCircle size={14} /> WhatsApp
              </a>
            )}
          </div>
        )}
        {c.notes && <p className="text-sm text-muted mt-2">{c.notes}</p>}
      </div>

      {c.type === "manufacturer" && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card p-5">
            <div className="label">GMP status</div>
            <div className={`font-medium capitalize ${gmpColor}`}>
              {c.gmp_status ?? "unknown"}
            </div>
          </div>
          <div className="card p-5">
            <div className="label">GMP expiry</div>
            <div className="text-primary">{formatDate(c.gmp_expiry)}</div>
          </div>
          <div className="card p-5">
            <div className="label">NDQAL</div>
            <div className="text-primary">
              {c.ndqal_registered ? "Registered" : "Not registered"}
            </div>
          </div>
          <div className="card p-5">
            <div className="label">NDQAL expiry</div>
            <div className="text-primary">{formatDate(c.ndqal_expiry)}</div>
          </div>
        </div>
      )}

      <div
        className={`grid gap-4 ${
          c.type === "trader" ? "grid-cols-2 md:grid-cols-4" : "grid-cols-3"
        }`}
      >
        <Stat value={c.tender_count} label="Tenders involved" />
        <Stat value={c.bid_count} label="Tender bids seen" />
        <Stat
          value={c.lowest_count}
          label="Times lowest in tender"
          tone="text-success"
        />
        {c.type === "trader" && (
          <Stat value={c.quote_count} label="Quotes to USECTA" />
        )}
      </div>

      <div className="card p-5 space-y-4">
        <h2 className="text-sm font-medium text-primary">
          Associated companies
        </h2>
        {c.type !== "agent" && (
          <AssociatedGroup
            title="Local agents"
            type="agent"
            rows={c.local_agents}
          />
        )}
        {c.type !== "manufacturer" && (
          <AssociatedGroup
            title="Manufacturers"
            type="manufacturer"
            rows={c.manufacturers}
          />
        )}
        {c.type !== "trader" && (
          <AssociatedGroup title="Traders" type="trader" rows={c.traders} />
        )}
      </div>

      <div className="card">
        <div className="px-5 py-3 border-b border-border flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-primary">
            Bid &amp; quote history ({rows.length})
          </h2>
          {tenders.length > 1 && (
            <select
              className="input max-w-[200px]"
              value={tender}
              onChange={(e) => setTender(e.target.value)}
            >
              <option value="">All tenders</option>
              {tenders.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </div>
        {rows.length === 0 ? (
          <div className="p-5 text-sm text-muted">
            No bids or quotes recorded for this{" "}
            {COMPANY_TYPE_LABEL[c.type].toLowerCase()}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted text-xs uppercase tracking-wide">
                  <th className="px-4 py-2 font-medium">Tender</th>
                  <th className="px-4 py-2 font-medium">Item</th>
                  {showQty && <th className="px-4 py-2 font-medium">Qty</th>}
                  <th className="px-4 py-2 font-medium">Local agent</th>
                  <th className="px-4 py-2 font-medium">Manufacturer</th>
                  <th className="px-4 py-2 font-medium">Trader</th>
                  <th className="px-4 py-2 font-medium">Quoted price</th>
                  <th className="px-4 py-2 font-medium">Price ({ccy})</th>
                  <th className="px-4 py-2 font-medium">Tender lowest</th>
                  <th className="px-4 py-2 font-medium">Δ vs lowest</th>
                  <th className="px-4 py-2 font-medium">USECTA bid</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-border align-top">
                    <td className="px-4 py-3 whitespace-nowrap">
                      {r.tender_id ? (
                        <Link
                          href={`/tenders/${r.tender_id}`}
                          className="mono text-accent hover:underline"
                        >
                          {r.tender_reference}
                        </Link>
                      ) : (
                        <span className="mono text-muted">—</span>
                      )}
                      {r.source === "quote" && (
                        <div className="text-[10px] text-accent mt-0.5">
                          quote to USECTA
                          {r.selected && " · selected"}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.item_id ? (
                        <Link
                          href={`/items/${r.item_id}`}
                          className="text-accent hover:underline"
                        >
                          {r.item_name}
                        </Link>
                      ) : (
                        <span className="text-primary">{r.item_name}</span>
                      )}
                    </td>
                    {showQty && (
                      <td className="px-4 py-3 mono text-muted whitespace-nowrap">
                        {r.quantity != null
                          ? `${r.quantity.toLocaleString()} ${r.unit ?? ""}`
                          : "—"}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      {r.source === "quote" ? (
                        <span className="text-muted">USECTA</span>
                      ) : (
                        <CompanyLink
                          type="agent"
                          company={r.local_agent}
                          selfId={c.id}
                        />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <CompanyLink
                        type="manufacturer"
                        company={r.manufacturer}
                        selfId={c.id}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <CompanyLink
                        type="trader"
                        company={r.trader}
                        selfId={c.id}
                      />
                    </td>
                    <td className="px-4 py-3 mono text-muted whitespace-nowrap">
                      {r.unit_price != null
                        ? formatMoney(r.unit_price, r.currency ?? "")
                        : "—"}
                    </td>
                    <td className="px-4 py-3 mono text-primary whitespace-nowrap">
                      {money(r.unit_price_lkr)}
                      {r.is_lowest_in_tender && (
                        <span className="ml-2 text-[10px] text-success">
                          lowest
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 mono text-muted whitespace-nowrap">
                      {money(r.tender_lowest_lkr)}
                    </td>
                    <td className="px-4 py-3 mono whitespace-nowrap">
                      <DiffCell pct={r.diff_pct} />
                    </td>
                    <td className="px-4 py-3 mono whitespace-nowrap">
                      {r.usecta_price_lkr != null ? (
                        <span className="text-accent">
                          {money(r.usecta_price_lkr)}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
