"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { STAFF_ROLES, api, clearTokens, getTokenRole } from "@/lib/api";
import { Logo, WebsiteLink } from "@/components/Brand";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.login(email, password);
      if (!STAFF_ROLES.includes(getTokenRole() ?? "")) {
        clearTokens();
        setError("This login is for USECTA staff. Suppliers sign in on the supplier portal.");
        return;
      }
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Logo size={64} className="mx-auto mb-3" />
          <h1 className="text-xl font-semibold text-primary">USECTA</h1>
          <p className="text-xs text-muted uppercase tracking-widest mt-1">
            Procurement System
          </p>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div>
            <label className="label">Email</label>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {error && <div className="text-sm text-danger">{error}</div>}
          <button className="btn-primary w-full justify-center" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-6 text-center text-xs">
          <WebsiteLink />
        </p>
      </div>
    </div>
  );
}
