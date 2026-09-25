"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { buyerApi } from "@/lib/buyer";
import AuthCard from "@/components/portal/AuthCard";

export default function BuyerRegister() {
  const router = useRouter();
  const [f, setF] = useState({ company_name: "", contact_person: "", email: "", password: "", phone: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await buyerApi.register({ ...f, phone: f.phone.trim() || undefined });
      router.push("/buyer/requests/new");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account");
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Create your account" subtitle="Takes a minute. Then post your first request.">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Company *</label>
          <input className="input" value={f.company_name} onChange={set("company_name")} required minLength={2} />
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
          <label className="label">Email *</label>
          <input className="input" type="email" value={f.email} onChange={set("email")} required autoComplete="username" />
        </div>
        <div>
          <label className="label">Create a password *</label>
          <input className="input" type="password" value={f.password} onChange={set("password")} required minLength={8}
            autoComplete="new-password" />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="text-sm text-muted text-center">
        Already have an account?{" "}
        <Link href="/buyer/login" className="text-accent hover:underline">Sign in</Link>
      </p>
    </AuthCard>
  );
}
