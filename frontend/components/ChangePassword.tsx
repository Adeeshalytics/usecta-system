"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const MIN = 12; // same as the server's rule (ChangePassword in schemas/auth.py)
const EMPTY = { current: "", next: "", again: "" };

export default function ChangePassword() {
  const [email, setEmail] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api.me().then((u) => setEmail(u.email)).catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.next.length < MIN) {
      setMsg({ ok: false, text: `Use ${MIN} or more characters for the new password.` });
      return;
    }
    if (form.next !== form.again) {
      setMsg({ ok: false, text: "The two new passwords do not match." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await api.changePassword(form.current, form.next);
      setForm(EMPTY);
      setMsg({ ok: true, text: "Password changed. Any other device signed in to your account has been signed out." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not change the password" });
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof EMPTY, label: string, autoComplete: string) => (
    <div>
      <label className="label" htmlFor={`password-${key}`}>{label}</label>
      <input
        id={`password-${key}`}
        className="input"
        type="password"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        autoComplete={autoComplete}
        maxLength={200}
        required
      />
    </div>
  );

  return (
    <div className="card">
      <div className="px-5 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-primary">Your password</h2>
        {email && <p className="text-[11px] text-muted">Signed in as {email}</p>}
      </div>
      <form onSubmit={submit} className="p-5 space-y-3">
        {/* Tells a password manager which account to update. */}
        <input type="email" value={email} autoComplete="username" readOnly hidden />
        <div className="grid sm:grid-cols-3 gap-3">
          {field("current", "Current password", "current-password")}
          {field("next", `New password (${MIN}+ characters)`, "new-password")}
          {field("again", "New password again", "new-password")}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={busy}>
            {busy ? "Changing…" : "Change password"}
          </button>
          {msg && (
            <p role="status" className={`text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>
          )}
        </div>
      </form>
    </div>
  );
}
