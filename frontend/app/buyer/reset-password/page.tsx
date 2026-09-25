"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { buyerApi } from "@/lib/buyer";
import AuthCard from "@/components/portal/AuthCard";

function Reset() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      setDone((await buyerApi.resetPassword(token, password)).status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password">
      {done ? (
        <>
          <p className="text-sm text-success">{done}</p>
          <Link href="/buyer/login" className="btn-primary w-full justify-center">
            Sign in
          </Link>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label">New password (8+ characters)</label>
            <input
              className="input"
              type="password"
              value={password}
              minLength={8}
              required
              autoComplete="new-password"
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Confirm password</label>
            <input
              className="input"
              type="password"
              value={confirm}
              minLength={8}
              required
              autoComplete="new-password"
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button className="btn-primary w-full justify-center" disabled={busy || !token}>
            {busy ? "Saving…" : "Save new password"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted">Loading…</div>}>
      <Reset />
    </Suspense>
  );
}
