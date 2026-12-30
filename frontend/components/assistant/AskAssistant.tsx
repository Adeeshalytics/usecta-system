"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircleQuestion, Mic, RotateCcw, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { MAX_QUESTION, askAssistant, assistantStatus, type AssistantTable, type AssistantTurn } from "@/lib/assistant";
import { canListen, canSpeak, listen, speak, stopSpeaking } from "@/lib/speech";

const EXAMPLES = [
  "When does SPMC 3 2026 close?",
  "What quantity of prednisolone is in SPMC 3 2026?",
  "Who had the lowest price for prednisolone, and who was their local agent?",
];
const VOICE_KEY = "usecta_ask_voice"; // "off" = don't read answers aloud

export default function AskAssistant() {
  const [open, setOpen] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [listening, setListening] = useState(false);
  const [aloud, setAloud] = useState(true);
  const [voice, setVoice] = useState({ listen: false, speak: false });

  const mic = useRef<ReturnType<typeof listen> | null>(null);
  const conversation = useRef(0); // goes up on "new conversation", so late replies are dropped
  const openRef = useRef(false);
  const aloudRef = useRef(true);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  openRef.current = open;
  aloudRef.current = aloud;

  useEffect(() => {
    setVoice({ listen: canListen(), speak: canSpeak() });
    try {
      setAloud(localStorage.getItem(VOICE_KEY) !== "off");
    } catch {
      /* storage blocked: keep the default */
    }
    return () => {
      mic.current?.cancel();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    assistantStatus()
      .then((s) => setConfigured(s.configured))
      .catch(() => setConfigured(null)); // asking will show the real problem
  }, [open]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, busy, problem, open]);

  const ask = useCallback(
    async (question: string, spoken: boolean) => {
      const q = question.trim();
      if (!q || busy) return;
      const id = conversation.current;
      const next: AssistantTurn[] = [...turns, { role: "user", content: q }];
      stopSpeaking();
      setTurns(next);
      setText("");
      setProblem("");
      setBusy(true);
      try {
        const reply = await askAssistant(next);
        if (id !== conversation.current) return;
        setTurns([...next, { role: "assistant", content: reply.answer, tables: reply.tables }]);
        if (spoken && aloudRef.current && openRef.current) speak(reply.answer);
      } catch (e) {
        if (id !== conversation.current) return;
        // Put the question back so it can be corrected or sent again.
        setTurns(turns);
        setText(q);
        setProblem(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Can't reach the portal. Check your connection.");
      } finally {
        if (id === conversation.current) setBusy(false);
      }
    },
    [busy, turns]
  );

  function toggleMic() {
    if (listening) {
      mic.current?.stop();
      return;
    }
    stopSpeaking();
    setProblem("");
    setListening(true);
    try {
      mic.current = listen(setText, (heard, why) => {
        mic.current = null;
        setListening(false);
        if (heard) ask(heard, true);
        else setProblem(why ?? "I didn't hear anything. Please try again.");
      });
    } catch {
      setListening(false);
      setProblem("Voice didn't start. Please try again or type.");
    }
  }

  function stopVoice() {
    mic.current?.cancel();
    mic.current = null;
    setListening(false);
    stopSpeaking();
  }

  function close() {
    stopVoice();
    setOpen(false);
    launcher.current?.focus();
  }

  function restart() {
    conversation.current += 1;
    stopVoice();
    setTurns([]);
    setText("");
    setProblem("");
    setBusy(false);
    input.current?.focus();
  }

  function toggleAloud() {
    if (aloud) stopSpeaking();
    setAloud(!aloud);
    try {
      localStorage.setItem(VOICE_KEY, aloud ? "off" : "on");
    } catch {
      /* applies until the page is reloaded */
    }
  }

  const off = configured === false;

  return (
    <>
      <button
        ref={launcher}
        onClick={() => setOpen(true)}
        className={`btn-primary fixed bottom-4 right-4 z-30 rounded-full shadow-lg ${open ? "invisible" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <MessageCircleQuestion size={18} /> Ask
      </button>

      {open && (
        <section
          role="dialog"
          aria-label="Ask about your records"
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="fixed inset-0 z-50 flex flex-col bg-surface sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(640px,calc(100dvh-2rem))] sm:w-[min(600px,calc(100vw-2rem))] sm:rounded-lg sm:border sm:border-border sm:shadow-xl"
        >
          <header className="flex items-center gap-1 border-b border-border px-4 py-3">
            <h2 className="mr-auto text-sm font-semibold text-primary">Ask</h2>
            {voice.speak && (
              <IconButton
                label={aloud ? "Spoken replies are on. Turn off" : "Spoken replies are off. Turn on"}
                onClick={toggleAloud}
              >
                {aloud ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </IconButton>
            )}
            <IconButton label="Start a new conversation" onClick={restart}>
              <RotateCcw size={17} />
            </IconButton>
            <IconButton label="Close" onClick={close}>
              <X size={18} />
            </IconButton>
          </header>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {off ? (
              <p className="text-muted">
                The assistant is not set up yet. An administrator needs to add the Anthropic key on the server.
              </p>
            ) : (
              turns.length === 0 && (
                <div className="space-y-2">
                  <p className="text-muted">Ask about tenders, quantities, bid prices, companies or shipments.</p>
                  {EXAMPLES.map((q) => (
                    <button
                      key={q}
                      onClick={() => ask(q, false)}
                      disabled={busy}
                      className="block w-full rounded-md border border-border px-3 py-2 text-left text-primary hover:bg-border/50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )
            )}
            {turns.map((t, i) =>
              t.role === "user" ? (
                <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-accent px-3 py-2 text-white">
                  {t.content}
                </p>
              ) : (
                <div key={i} className="space-y-3">
                  <p className="whitespace-pre-wrap break-words leading-relaxed text-primary">{t.content}</p>
                  {t.tables?.map((table, n) => <Evidence key={n} table={table} />)}
                </div>
              )
            )}
            {busy && <p className="text-muted">Looking it up…</p>}
            {problem && (
              <p role="alert" className="text-danger">
                {problem}
              </p>
            )}
            <div ref={end} />
          </div>

          <form
            className="flex items-end gap-2 border-t border-border p-3"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text, false);
            }}
          >
            <textarea
              ref={input}
              rows={2}
              value={text}
              maxLength={MAX_QUESTION}
              disabled={off}
              readOnly={listening}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!listening) ask(text, false);
                }
              }}
              placeholder={listening ? "Listening…" : "Type a question"}
              aria-label="Your question"
              className="input resize-none"
            />
            {voice.listen && (
              <button
                type="button"
                onClick={toggleMic}
                disabled={busy || off}
                aria-pressed={listening}
                aria-label={listening ? "Stop listening" : "Ask by voice"}
                title={listening ? "Stop listening" : "Ask by voice"}
                className={`btn-ghost shrink-0 px-3 disabled:opacity-50 ${listening ? "border-danger text-danger" : ""}`}
              >
                {listening ? <Square size={18} /> : <Mic size={18} />}
              </button>
            )}
            <button
              type="submit"
              disabled={busy || off || listening || !text.trim()}
              aria-label="Send question"
              title="Send question"
              className="btn-primary shrink-0 px-3 disabled:opacity-50"
            >
              <Send size={18} />
            </button>
          </form>
        </section>
      )}
    </>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="rounded-md p-2 text-muted hover:text-primary">
      {children}
    </button>
  );
}

/** The records behind an answer, exactly as the portal holds them. */
function Evidence({ table }: { table: AssistantTable }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-xs">
        <caption className="px-3 py-2 text-left font-medium text-muted">{table.title}</caption>
        <thead>
          <tr className="border-y border-border text-left text-muted">
            {table.columns.map((c) => (
              <th key={c} className="whitespace-nowrap px-3 py-1.5 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className="border-b border-border align-top last:border-0">
              {r.cells.map((cell, n) => (
                <td
                  key={n}
                  className={`px-3 py-2 tabular-nums ${cell === "not recorded" ? "text-muted" : "text-primary"} ${
                    n === 0 || cell.length < 24 ? "whitespace-nowrap" : "cell-wrap min-w-[10rem]"
                  }`}
                >
                  {n === 0 ? (
                    <Link href={r.link} className="text-accent underline-offset-2 hover:underline">
                      {cell}
                    </Link>
                  ) : (
                    cell
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
