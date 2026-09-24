"use client";

import { useEffect, useState } from "react";
import { portal, type SupplierProfile } from "@/lib/portal";
import { usePortalMe } from "@/components/portal/PortalShell";

type Form = Omit<SupplierProfile, "id" | "email">;
const KEYS: (keyof Form)[] = ["name", "business_type", "country", "contact_person", "phone", "website", "address"];

export default function CompanyProfile() {
  const { me, reload } = usePortalMe();
  const [form, setForm] = useState<Form | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me) setForm(Object.fromEntries(KEYS.map((k) => [k, me.supplier[k] ?? ""])) as Form);
  }, [me]);

  if (!me || !form) return <div className="text-sm text-muted">Loading…</div>;

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await portal.updateProfile(
        Object.fromEntries(KEYS.map((k) => [k, (form![k] ?? "").trim() || null])) as Partial<SupplierProfile>
      );
      reload();
      setMsg({ ok: true, text: "Saved" });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-primary">Company profile</h1>
        <p className="text-sm text-muted">
          Signed in as {me.name} ({me.email}){me.email_verified ? "" : " · email not yet verified"}
        </p>
      </div>
      <form onSubmit={save} className="card p-5 space-y-4">
        <div>
          <label className="label">Company name</label>
          <input className="input" value={form.name} onChange={set("name")} required minLength={2} />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Business type</label>
            <select className="input" value={form.business_type ?? ""} onChange={set("business_type")}>
              <option value="trader">Trader / exporter</option>
              <option value="manufacturer">Manufacturer</option>
              <option value="both">Both</option>
            </select>
          </div>
          <div>
            <label className="label">Country</label>
            <input className="input" value={form.country ?? ""} onChange={set("country")} />
          </div>
          <div>
            <label className="label">Contact person</label>
            <input className="input" value={form.contact_person ?? ""} onChange={set("contact_person")} />
          </div>
          <div>
            <label className="label">Phone / WhatsApp</label>
            <input className="input" value={form.phone ?? ""} onChange={set("phone")} />
          </div>
        </div>
        <div>
          <label className="label">Website</label>
          <input className="input" value={form.website ?? ""} onChange={set("website")} />
        </div>
        <div>
          <label className="label">Address</label>
          <textarea className="input" rows={3} value={form.address ?? ""} onChange={set("address")} />
        </div>
        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          {msg && <span className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.text}</span>}
        </div>
      </form>
    </div>
  );
}
