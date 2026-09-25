"use client";

import Link from "next/link";
import { useState } from "react";
import { buyerApi } from "@/lib/buyer";
import AuthCard from "@/components/portal/AuthCard";

export default function BuyerForgotPassword() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setDone((await buyerApi.forgotPassword(email)).status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Reset your password" subtitle="We will email you a link to choose a new password.">
      {done ? (
        <p className="text-sm text-success">{done}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label">Email</label>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full justify-center" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
      <Link href="/buyer/login" className="text-sm text-accent hover:underline block text-center">
        Back to sign in
      </Link>
    </AuthCard>
  );
}
