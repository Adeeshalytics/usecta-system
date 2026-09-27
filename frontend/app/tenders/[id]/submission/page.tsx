"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FilePlus } from "lucide-react";
import { api } from "@/lib/api";
import type { OutcomeSummary, Submission, SubmissionItem } from "@/lib/types";
import { useCurrency } from "@/lib/currency";

const OUTCOMES = ["won", "lost", "no_award", "partial"];
const OUTCOME_STYLE: Record<string, string> = {
  won: "text-success",
  lost: "text-danger",
  no_award: "text-muted",
  partial: "text-warning",
};

export default function SubmissionPage() {
  const { id } = useParams() as { id: string };
  const [subs, setSubs] = useState<Submission[]>([]);
  const [summary, setSummary] = useState<OutcomeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    Promise.all([api.listSubmissions(id), api.outcomesSummary(id)])
      .then(([s, sum]) => {
        setSubs(s);
        setSummary(sum);
      })
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(load, [load]);

  async function createSubmission() {
    setCreating(true);
    try {
      await api.createSubmission(id, { submitted_by: "current user" });
      load();
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <div className="text-sm text-muted">Loading…</div>;

  return (
    <div className="space-y-6 max-w-5xl">
      <Link
        href={`/tenders/${id}`}
        className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary"
      >
        <ArrowLeft size={16} /> Back to tender
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[10rem]">
          <h1 className="text-lg font-semibold text-primary">
            Bid Submission & Outcomes
          </h1>
          <p className="text-sm text-muted">
            Record your submission, then log the award outcome per item. Losses
            with an awarded local agent feed back into the price history.
          </p>
        </div>
        <button className="btn-primary" onClick={createSubmission} disabled={creating}>
          <FilePlus size={16} /> {creating ? "Recording…" : "Record submission"}
        </button>
      </div>

      {summary && summary.total > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {(
            [
              ["Won", summary.won, "text-success"],
              ["Lost", summary.lost, "text-danger"],
              ["No Award", summary.no_award, "text-muted"],
              ["Partial", summary.partial, "text-warning"],
              ["Pending", summary.pending, "text-primary"],
            ] as const
          ).map(([label, val, color]) => (
            <div key={label} className="card p-4">
              <div className={`text-2xl font-semibold mono ${color}`}>{val}</div>
              <div className="text-xs text-muted mt-1">{label}</div>
            </div>
          ))}
        </div>
      )}

      {subs.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="text-sm text-muted">
            No submission recorded yet. Select traders in the workspace, then
            click &quot;Record submission&quot; — it captures each item&apos;s
            selected trader and bid price.
          </p>
        </div>
      ) : (
        subs.map((sub) => (
          <div key={sub.id} className="card">
            <div className="px-5 py-3 border-b border-border flex items-center justify-between">
              <h2 className="text-sm font-medium text-primary">
                Submission · {sub.submitted_by ?? "—"}
              </h2>
              <span className="text-xs text-muted">
                {sub.items.length} item{sub.items.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted text-xs uppercase tracking-wide">
                    <th className="px-5 py-2 font-medium">Item</th>
                    <th className="px-5 py-2 font-medium">Trader</th>
                    <th className="px-5 py-2 font-medium">Bid (LKR)</th>
                    <th className="px-5 py-2 font-medium">Outcome</th>
                    <th className="px-5 py-2 font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {sub.items.map((it) => (
                    <OutcomeRow key={it.id} item={it} onSaved={load} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function OutcomeRow({
  item,
  onSaved,
}: {
  item: SubmissionItem;
  onSaved: () => void;
}) {
  const { money } = useCurrency();
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState(item.outcome ?? "won");
  const [awardedPrice, setAwardedPrice] = useState("");
  const [awardedAgent, setAwardedAgent] = useState("");
  const [busy, setBusy] = useState(false);

  const needsAward = outcome === "lost" || outcome === "partial";

  async function save() {
    setBusy(true);
    try {
      await api.recordOutcome(item.id, {
        outcome,
        awarded_price_lkr: needsAward && awardedPrice ? parseFloat(awardedPrice) : null,
        awarded_agent_name: needsAward && awardedAgent ? awardedAgent : null,
      });
      setEditing(false);
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr className="border-t border-border align-top">
      <td className="px-5 py-3 text-primary cell-wrap">{item.item_name ?? "—"}</td>
      <td className="px-5 py-3 text-muted">{item.trader_name ?? "—"}</td>
      <td className="px-5 py-3 mono text-primary">
        {money(item.final_bid_price_lkr)}
      </td>
      <td className="px-5 py-3">
        {item.outcome ? (
          <span className={`capitalize ${OUTCOME_STYLE[item.outcome] ?? ""}`}>
            {item.outcome.replace("_", " ")}
            {item.awarded_price_lkr && (
              <span className="text-muted ml-2 text-xs mono">
                (awarded {money(item.awarded_price_lkr)})
              </span>
            )}
          </span>
        ) : (
          <span className="text-muted text-xs">not recorded</span>
        )}
      </td>
      <td className="px-5 py-3">
        {!editing ? (
          <button
            onClick={() => setEditing(true)}
            className="text-xs text-accent hover:underline"
          >
            {item.outcome ? "Edit" : "Record"}
          </button>
        ) : (
          <div className="space-y-2 min-w-[220px]">
            <select
              className="input"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
            >
              {OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {o.replace("_", " ")}
                </option>
              ))}
            </select>
            {needsAward && (
              <>
                <input
                  className="input mono"
                  placeholder="Awarded price (LKR)"
                  type="number"
                  value={awardedPrice}
                  onChange={(e) => setAwardedPrice(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Awarded agent name"
                  value={awardedAgent}
                  onChange={(e) => setAwardedAgent(e.target.value)}
                />
              </>
            )}
            <div className="flex gap-2">
              <button className="btn-primary text-xs py-1" onClick={save} disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </button>
              <button
                className="btn-ghost text-xs py-1"
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </td>
    </tr>
  );
}
