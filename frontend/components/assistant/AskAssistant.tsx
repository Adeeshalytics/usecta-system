"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircleQuestion, Mic, RotateCcw, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import {
  MAX_QUESTION,
  askAssistant,
  assistantStatus,
  spokenReply,
  type AssistantTable,
  type AssistantTurn,
} from "@/lib/assistant";
import { NOTHING_HEARD, canListen, canSpeak, listen, speak, stopSpeaking } from "@/lib/speech";
import type { HandsFreeState } from "@/lib/handsfree";
import { useHandsFree } from "./useHandsFree";

const EXAMPLES = [
  "When does SPMC 3 2026 close?",
  "What quantity of prednisolone is in SPMC 3 2026?",
  "Who had the lowest price for prednisolone, and who was their local agent?",
];
const STATUS = {
  off: "",
  waiting: "Waiting for “Hello USECTA”",
  listening: "Listening. Say “thank you” when you're done",
  thinking: "Looking it up…",
  speaking: "Speaking. Say “stop” to interrupt",
};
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
  const turnsRef = useRef<AssistantTurn[]>([]);
  const busyRef = useRef(false);
  const byHand = useRef(false); // opened with a click, so the text box may take the focus
  openRef.current = open;
  aloudRef.current = aloud;

  const show = useCallback((next: AssistantTurn[]) => {
    turnsRef.current = next;
    setTurns(next);
  }, []);

  /** Ask and show the answer; resolves with the words to read out. */
  const submit = useCallback(
    async (question: string): Promise<string> => {
      if (busyRef.current) throw new Error("I'm still working on the last question.");
      const id = conversation.current;
      const before = turnsRef.current;
      const next: AssistantTurn[] = [...before, { role: "user", content: question.slice(0, MAX_QUESTION) }];
      show(next);
      setProblem("");
      busyRef.current = true;
      setBusy(true);
      try {
        const reply = await askAssistant(next);
        if (id !== conversation.current) return "";
        show([...next, { role: "assistant", content: reply.answer, general: reply.general, tables: reply.tables }]);
        return spokenReply(reply);
      } catch (e) {
        if (id !== conversation.current) return "";
        show(before);
        const why = e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Can't reach the portal. Check your connection.";
        setProblem(why);
        throw new Error(why);
      } finally {
        if (id === conversation.current) {
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [show]
  );

  const hands = useHandsFree({ ask: submit, aloud: () => aloudRef.current, onHeard: setText });
  const handsOn = hands.setup === "on";

  // "Hello USECTA" opens the panel.
  useEffect(() => {
    if (hands.awake) setOpen(true);
  }, [hands.awake]);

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
    if (byHand.current) input.current?.focus();
    assistantStatus()
      .then((s) => setConfigured(s.configured))
      .catch(() => setConfigured(null)); // asking will show the real problem
  }, [open]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, busy, problem, open]);

  async function ask(question: string, spoken: boolean) {
    const q = question.trim();
    if (!q || busy) return;
    hands.sleep();
    stopSpeaking();
    setText("");
    try {
      const words = await submit(q);
      if (spoken && aloudRef.current && openRef.current) speak(words);
    } catch {
      setText(q); // so it can be corrected or sent again
    }
  }

  function toggleMic() {
    if (handsOn) {
      if (hands.awake) hands.sleep();
      else hands.wake();
      return;
    }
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
        else {
          setText("");
          setProblem(why ?? NOTHING_HEARD);
        }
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
    hands.sleep();
    stopSpeaking();
  }

  function close() {
    stopVoice();
    setOpen(false);
    if (byHand.current) launcher.current?.focus();
    byHand.current = false;
  }

  function restart() {
    conversation.current += 1;
    stopVoice();
    show([]);
    setText("");
    setProblem("");
    busyRef.current = false;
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
  const micOn = listening || hands.state === "listening";

  return (
    <>
      <button
        ref={launcher}
        onClick={() => {
          byHand.current = true;
          setOpen(true);
        }}
        className={`btn-primary fixed bottom-4 right-4 z-30 rounded-full shadow-lg ${open ? "invisible" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {handsOn ? <Orb state={hands.state} /> : <MessageCircleQuestion size={18} />}
        {handsOn ? "Say “Hello USECTA”" : hands.setup === "needs-click" ? "Click anywhere to resume listening" : "Ask"}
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

          {hands.supported && !off && <HandsFreeBar hands={hands} />}

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {off ? (
              <p className="text-muted">
                The assistant is not set up yet. An administrator needs to add the Anthropic key on the server.
              </p>
            ) : (
              turns.length === 0 && (
                <div className="space-y-2">
                  <p className="text-muted">Ask about tenders, quantities, bid prices, companies or shipments, or a general question.</p>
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
                  {t.content && <p className="whitespace-pre-wrap break-words leading-relaxed text-primary">{t.content}</p>}
                  {t.general && (
                    <div className="rounded-md border border-border px-3 py-2">
                      <p className="mb-1 text-xs font-medium text-warning">General knowledge, not from your records</p>
                      <p className="whitespace-pre-wrap break-words leading-relaxed text-primary">{t.general}</p>
                    </div>
                  )}
                  {t.tables?.map((table, n) => <Evidence key={n} table={table} />)}
                </div>
              )
            )}
            {busy && <p className="text-muted">Looking it up…</p>}
            {(problem || hands.problem) && (
              <p role="alert" className="text-danger">
                {problem || hands.problem}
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
              readOnly={micOn}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!micOn) ask(text, false);
                }
              }}
              placeholder={micOn ? "Listening…" : "Type a question"}
              aria-label="Your question"
              className="input resize-none"
            />
            {voice.listen && (
              <button
                type="button"
                onClick={toggleMic}
                disabled={(busy && !handsOn) || off}
                aria-pressed={micOn}
                aria-label={micOn ? "Stop listening" : "Ask by voice"}
                title={micOn ? "Stop listening" : "Ask by voice"}
                className={`btn-ghost shrink-0 px-3 disabled:opacity-50 ${micOn ? "border-danger text-danger" : ""}`}
              >
                {micOn ? <Square size={18} /> : <Mic size={18} />}
              </button>
            )}
            <button
              type="submit"
              disabled={busy || off || micOn || !text.trim()}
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

/** A small light that shows what the assistant is doing. */
function Orb({ state }: { state: HandsFreeState }) {
  const look = {
    off: "bg-muted",
    waiting: "bg-accent ring-2 ring-white/60",
    listening: "bg-success motion-safe:animate-ping-slow",
    thinking: "bg-warning motion-safe:animate-pulse",
    speaking: "bg-accent motion-safe:animate-ping-slow",
  }[state];
  return <span aria-hidden="true" className={`inline-block h-3 w-3 shrink-0 rounded-full ${look}`} />;
}

function HandsFreeBar({ hands }: { hands: ReturnType<typeof useHandsFree> }) {
  const { setup, state } = hands;
  const line = {
    off: "Say “Hello USECTA” instead of clicking. This computer listens for its name on the device; after that, what you say is sent online to be answered.",
    preparing: "Getting ready. The first time downloads about 60 MB…",
    "needs-click": "Click anywhere to resume listening.",
    "other-tab": "Another portal tab is listening. Close it to use this one.",
    on: hands.muted ? "Click anywhere once so I can speak." : STATUS[state],
  }[setup];
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-2.5 text-xs text-muted">
      {setup === "on" && <Orb state={state} />}
      <p className="flex-1" role="status">
        {line}
      </p>
      <button
        onClick={setup === "off" ? hands.turnOn : hands.turnOff}
        className="shrink-0 rounded-md border border-border px-2.5 py-1.5 font-medium text-primary hover:bg-border/50"
      >
        {setup === "off" ? "Turn on hands-free" : "Turn off"}
      </button>
    </div>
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
