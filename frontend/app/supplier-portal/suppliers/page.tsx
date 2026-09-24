"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { portalAdmin, type AdminSupplierRow } from "@/lib/portal";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";

export default function Suppliers() {
  const [rows, setRows] = useState<AdminSupplierRow[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    portalAdmin.suppliers().then(setRows).catch((e) => setError(e.message));
  }, []);

  function replace(row: AdminSupplierRow) {
    setRows((rs) => rs?.map((r) => (r.id === row.id ? row : r)) ?? null);
  }

  async function toggleBlock(s: AdminSupplierRow) {
    const blocking = s.status === "active";
    if (blocking && !confirm(`Block ${s.name}? Their users will lose access to the portal.`)) return;
    try {
      replace(await portalAdmin.updateSupplier(s.id, { status: blocking ? "blocked" : "active" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update");
    }
  }

  async function verify(s: AdminSupplierRow, userId: string) {
    try {
      replace(await portalAdmin.verifyUser(s.id, userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify");
    }
  }

  const needle = q.trim().toLowerCase();
  const shown = (rows ?? []).filter(
    (s) => !needle || `${s.name} ${s.country ?? ""} ${s.users.map((u) => u.email).join(" ")}`.toLowerCase().includes(needle)
  );

  return (
    <div className="space-y-5">
      <Link href="/supplier-portal" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary">
        <ArrowLeft size={16} /> Supplier Portal
      </Link>
      <div>
        <h1 className="text-lg font-semibold text-primary">Registered suppliers</h1>
        <p className="text-sm text-muted">
          Companies that signed up on the portal. Block a company to remove its access.
        </p>
      </div>
      <div className="relative max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input className="input pl-9" placeholder="Search company, country or email…" value={q}
          onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!rows ? (
        <div className="card p-6 text-sm text-muted">Loading…</div>
      ) : shown.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">No suppliers yet.</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted text-xs uppercase tracking-wide">
                <th className="px-4 py-2.5 font-medium">Company</th>
                <th className="px-4 py-2.5 font-medium">Users</th>
                <th className="px-4 py-2.5 font-medium">Offers</th>
                <th className="px-4 py-2.5 font-medium">Joined</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id} className="border-t border-border align-top">
                  <td className="px-4 py-3">
                    <div className="text-primary">{s.name}</div>
                    <div className="text-xs text-muted">
                      {[s.business_type, s.country, s.phone].filter(Boolean).join(" · ")}
                    </div>
                    {s.website && <div className="text-xs text-muted truncate max-w-[260px]">{s.website}</div>}
                  </td>
                  <td className="px-4 py-3 space-y-1">
                    {s.users.map((u) => (
                      <div key={u.id} className="text-xs">
                        <span className="text-primary">{u.name}</span>{" "}
                        <a href={`mailto:${u.email}`} className="text-accent hover:underline">{u.email}</a>{" "}
                        {u.email_verified ? (
                          <span className="text-success">verified</span>
                        ) : (
                          <button onClick={() => verify(s, u.id)} className="text-warning hover:underline"
                            title="Mark this email as verified">
                            unverified — mark verified
                          </button>
                        )}
                      </div>
                    ))}
                  </td>
                  <td className="px-4 py-3 mono text-primary">{s.offer_count}</td>
                  <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">{formatDate(s.created_at)}</td>
                  <td className="px-4 py-3">
                    <span className={cn("px-2 py-0.5 rounded text-[11px]",
                      s.status === "active" ? "bg-success/15 text-success" : "bg-danger/15 text-danger")}>
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => toggleBlock(s)}
                      className={cn("text-xs hover:underline", s.status === "active" ? "text-danger" : "text-accent")}>
                      {s.status === "active" ? "Block" : "Unblock"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
