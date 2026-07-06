"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { Manufacturer, Trader } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export default function ManufacturerDetailPage() {
  const { id } = useParams() as { id: string };
  const [m, setM] = useState<Manufacturer | null>(null);
  const [traders, setTraders] = useState<Trader[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getManufacturer(id), api.manufacturerTraders(id)])
      .then(([man, tr]) => {
        setM(man);
        setTraders(tr);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="text-sm text-muted">Loading…</div>;
  if (!m) return <div className="text-sm text-danger">Not found.</div>;

  const gmpColor =
    m.gmp_status === "valid"
      ? "text-success"
      : m.gmp_status === "expired"
      ? "text-danger"
      : "text-muted";

  return (
    <div className="space-y-6 max-w-4xl">
      <Link
        href="/manufacturers"
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to manufacturers
      </Link>

      <div>
        <h1 className="text-xl font-semibold text-primary">{m.name}</h1>
        <p className="text-sm text-muted mt-1">{m.country ?? "—"}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-5">
          <div className="label">GMP status</div>
          <div className={`font-medium capitalize ${gmpColor}`}>
            {m.gmp_status ?? "unknown"}
          </div>
        </div>
        <div className="card p-5">
          <div className="label">GMP expiry</div>
          <div className="text-primary">{formatDate(m.gmp_expiry)}</div>
        </div>
        <div className="card p-5">
          <div className="label">NDQAL</div>
          <div className="text-primary">
            {m.ndqal_registered ? "Registered" : "Not registered"}
          </div>
        </div>
        <div className="card p-5">
          <div className="label">NDQAL expiry</div>
          <div className="text-primary">{formatDate(m.ndqal_expiry)}</div>
        </div>
      </div>

      {m.website && (
        <div className="card p-5">
          <div className="label">Website</div>
          <a
            href={m.website}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            {m.website}
          </a>
        </div>
      )}

      <div className="card">
        <div className="px-5 py-3 border-b border-border">
          <h2 className="text-sm font-medium text-primary">
            Traders representing this manufacturer ({traders.length})
          </h2>
        </div>
        {traders.length === 0 ? (
          <div className="p-5 text-sm text-muted">
            No linked traders. Link them from a trader&apos;s profile.
          </div>
        ) : (
          <div className="p-5 flex flex-wrap gap-2">
            {traders.map((t) => (
              <Link
                key={t.id}
                href={`/traders/${t.id}`}
                className="px-3 py-1 rounded-full bg-border/50 text-sm text-primary hover:bg-border"
              >
                {t.company_name}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
