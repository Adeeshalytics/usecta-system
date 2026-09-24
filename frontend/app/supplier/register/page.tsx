"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { portal, type RegisterBody } from "@/lib/portal";
import AuthCard from "@/components/portal/AuthCard";

const EMPTY: RegisterBody = {
  company_name: "",
  business_type: "trader",
  country: "",
  contact_person: "",
  phone: "",
  email: "",
  password: "",
  address: "",
  website: "",
};

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export default function PortalRegister() {
  const router = useRouter();
  const [f, setF] = useState<RegisterBody>(EMPTY);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof RegisterBody) => (e: React.ChangeEvent<Field>) =>
    setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (f.password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      // Send optional fields only when filled in.
      const body = Object.fromEntries(
        Object.entries(f).map(([k, v]) => [k, typeof v === "string" && !v.trim() ? undefined : v])
      ) as RegisterBody;
      await portal.register(body);
      router.push("/supplier/tenders");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title="Register your company"
      subtitle="One account per person; colleagues can register with their own email."
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Company name *</label>
          <input className="input" value={f.company_name} onChange={set("company_name")} required minLength={2} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Business type *</label>
            <select className="input" value={f.business_type} onChange={set("business_type")}>
              <option value="trader">Trader / exporter</option>
              <option value="manufacturer">Manufacturer</option>
              <option value="both">Both</option>
            </select>
          </div>
          <div>
            <label className="label">Country *</label>
            <input className="input" value={f.country} onChange={set("country")} required minLength={2} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Your name *</label>
            <input className="input" value={f.contact_person} onChange={set("contact_person")} required minLength={2} />
          </div>
          <div>
            <label className="label">Phone / WhatsApp</label>
            <input className="input" value={f.phone} onChange={set("phone")} />
          </div>
        </div>
        <div>
          <label className="label">Website</label>
          <input className="input" value={f.website} onChange={set("website")} placeholder="https://" />
        </div>
        <div>
          <label className="label">Address</label>
          <textarea className="input" rows={2} value={f.address} onChange={set("address")} />
        </div>
        <div>
          <label className="label">Email *</label>
          <input className="input" type="email" value={f.email} onChange={set("email")} required autoComplete="username" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Password * (8+ characters)</label>
            <input
              className="input"
              type="password"
              value={f.password}
              onChange={set("password")}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </div>
          <div>
            <label className="label">Confirm password *</label>
            <input
              className="input"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </div>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="text-sm text-muted text-center">
        Already registered?{" "}
        <Link href="/supplier/login" className="text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
