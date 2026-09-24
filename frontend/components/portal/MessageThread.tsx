"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import type { OfferMessage } from "@/lib/portal";
import { cn } from "@/lib/utils";
import { formatDateTime } from "./format";

/** Message thread on an offer. `me` decides which side renders on the right. */
export default function MessageThread({
  messages,
  me,
  canSend,
  disabledReason,
  onSend,
}: {
  messages: OfferMessage[];
  me: "staff" | "supplier";
  canSend: boolean;
  disabledReason?: string;
  onSend: (body: string) => Promise<void>;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(text.trim());
      setText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="px-5 py-3 border-b border-border">
        <h2 className="text-sm font-medium text-primary">Messages</h2>
      </div>
      <div className="p-5 space-y-3 max-h-[420px] overflow-y-auto">
        {messages.length === 0 && (
          <p className="text-sm text-muted">No messages yet.</p>
        )}
        {messages.map((m) =>
          m.kind === "status" || m.author_side === "system" ? (
            <div key={m.id} className="text-center">
              <span className="inline-block text-[11px] text-muted bg-border/40 rounded px-2 py-1 whitespace-pre-line">
                {m.body} · {formatDateTime(m.created_at)}
              </span>
            </div>
          ) : (
            <div
              key={m.id}
              className={cn("flex", m.author_side === me ? "justify-end" : "justify-start")}
            >
              <div
                className={cn(
                  "max-w-[80%] rounded-lg px-3 py-2 text-sm",
                  m.author_side === me ? "bg-accent/15 text-primary" : "bg-border/50 text-primary"
                )}
              >
                <div className="text-[11px] text-muted mb-0.5">
                  {m.author_name ?? (m.author_side === "staff" ? "USECTA" : "Supplier")} ·{" "}
                  {formatDateTime(m.created_at)}
                </div>
                <div className="whitespace-pre-line">{m.body}</div>
              </div>
            </div>
          )
        )}
      </div>
      <form onSubmit={send} className="px-5 py-3 border-t border-border space-y-2">
        {canSend ? (
          <div className="flex gap-2">
            <textarea
              className="input min-h-[44px]"
              rows={2}
              placeholder="Write a message…"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={4000}
            />
            <button className="btn-primary self-end" disabled={busy || !text.trim()}>
              <Send size={15} /> Send
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted">{disabledReason}</p>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </form>
    </div>
  );
}
