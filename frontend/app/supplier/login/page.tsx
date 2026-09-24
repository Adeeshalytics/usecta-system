"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, clearTokens, getTokenRole } from "@/lib/api";
import AuthCard from "@/components/portal/AuthCard";

export default function PortalLogin() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.login(email, password);
      if (getTokenRole() !== "supplier") {
        clearTokens();
        setError("This sign-in is for suppliers. USECTA staff use the staff login.");
        return;
      }
      router.push("/supplier/tenders");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Supplier sign in" subtitle="Access tenders and your offers">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label">Email</label>
          <input
            className="input"
            type="email"
            value={email}
            autoComplete="username"
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="label">Password</label>
          <input
            className="input"
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full justify-center" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <div className="flex justify-between text-sm">
        <Link href="/supplier/forgot-password" className="text-accent hover:underline">
          Forgot password?
        </Link>
        <Link href="/supplier/register" className="text-accent hover:underline">
          Register your company
        </Link>
      </div>
    </AuthCard>
  );
}
