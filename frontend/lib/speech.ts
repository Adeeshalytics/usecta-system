// The browser's own speech features (Chrome and Edge). Recognition may be
// processed online by the browser's maker; nothing is recorded by the portal.

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  phrases?: unknown[];
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface LanguageOptions {
  langs: string[];
  processLocally: true;
}
interface RecognitionClass {
  new (): Recognition;
  available?(o: LanguageOptions): Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  install?(o: LanguageOptions): Promise<boolean>;
}
interface SpeechWindow {
  SpeechRecognition?: RecognitionClass;
  webkitSpeechRecognition?: RecognitionClass;
  SpeechRecognitionPhrase?: new (phrase: string, boost: number) => unknown;
}

const speechWindow = () => window as unknown as SpeechWindow;

function recognitionClass(): RecognitionClass | undefined {
  if (typeof window === "undefined") return undefined;
  return speechWindow().SpeechRecognition ?? speechWindow().webkitSpeechRecognition;
}

export const canListen = () => !!recognitionClass();
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

const english = () => (navigator.language?.startsWith("en") ? navigator.language : "en-GB");

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it for this site in the browser, then try again.",
  "service-not-allowed": "Voice is blocked in this browser. Please type your question.",
  "audio-capture": "No microphone was found.",
  "no-speech": "I didn't hear anything. Please try again.",
  network: "Voice needs an internet connection. Please type your question.",
};

/** Listen for one question. onDone gets the words heard, or "" with a reason. */
export function listen(onHeard: (text: string) => void, onDone: (text: string, problem?: string) => void) {
  const rec = new (recognitionClass()!)();
  let heard = "";
  let error = "";
  let cancelled = false;
  rec.lang = english();
  rec.interimResults = true;
  rec.onresult = (e) => {
    if (cancelled) return;
    heard = Array.from(e.results).map((r) => r[0].transcript).join(" ").trim();
    onHeard(heard);
  };
  rec.onerror = (e) => {
    error = e.error;
  };
  rec.onend = () => {
    if (cancelled) return;
    if (error) onDone("", PROBLEMS[error] ?? "Voice didn't work this time. Please try again or type.");
    else onDone(heard);
  };
  rec.start();
  return {
    stop: () => rec.stop(),
    cancel: () => {
      cancelled = true;
      rec.abort();
    },
  };
}
export const NOTHING_HEARD = PROBLEMS["no-speech"];

// ---- On-device listening, for the wake word. The audio stays on this computer.

const LOCAL: LanguageOptions = { langs: ["en-US"], processLocally: true };
let hintsWork = true;

export const canListenLocally = () => {
  const c = recognitionClass();
  return !!c?.available && !!c.install && "processLocally" in c.prototype;
};

/** Make sure the language pack is there (about 60 MB the first time). Browsers
 *  allow the download only after a click: "needs-click" means try again on one. */
export async function prepareLocalListening(): Promise<"ready" | "needs-click" | "unavailable"> {
  const c = recognitionClass();
  if (!canListenLocally() || (await c!.available!(LOCAL)) === "unavailable") return "unavailable";
  try {
    return (await c!.install!(LOCAL)) ? "ready" : "unavailable";
  } catch {
    return "needs-click";
  }
}

export function listenLocally(on: { heard(text: string, partial?: boolean): void; ended(problem?: string): void }) {
  const rec = new (recognitionClass()!)();
  let problem: string | undefined;
  let cancelled = false;
  rec.lang = LOCAL.langs[0];
  rec.continuous = true;
  rec.interimResults = true;
  rec.processLocally = true;
  const Phrase = speechWindow().SpeechRecognitionPhrase;
  if (Phrase && hintsWork) {
    try {
      rec.phrases = [new Phrase("hello usecta", 6), new Phrase("usecta", 6)];
    } catch {
      hintsWork = false;
    }
  }
  rec.onresult = (e) => {
    for (let i = e.resultIndex; !cancelled && i < e.results.length; i++)
      on.heard(e.results[i][0].transcript.trim(), !e.results[i].isFinal);
  };
  rec.onerror = (e) => {
    if (e.error === "phrases-not-supported") hintsWork = false;
    else if (e.error !== "no-speech" && e.error !== "aborted")
      problem = PROBLEMS[e.error] ?? "Hands-free listening stopped working in this browser.";
  };
  rec.onend = () => {
    if (!cancelled) on.ended(problem);
  };
  rec.start();
  return {
    cancel: () => {
      cancelled = true;
      rec.abort();
    },
  };
}

// ---- Speaking

let current: { utterance: SpeechSynthesisUtterance; finish: (blocked: boolean) => void } | null = null;

/** Read text aloud. Resolves when finished or stopped; true means the browser
 *  refused because nobody has clicked on the page yet. */
export function speak(text: string): Promise<boolean> {
  stopSpeaking();
  if (!canSpeak() || !text.trim()) return Promise.resolve(false);
  // Say "3 of 2026", not "slash", and full words for currency and weight.
  const said = text
    .replace(/\b([A-Z]{2,})\/0*(\d+)\/(\d{4})\b/g, "$1 $2 of $3")
    .replace(/\bUSD ([\d,.]*\d)/g, "$1 US dollars")
    .replace(/\bLKR ([\d,.]*\d)/g, "$1 rupees")
    .replace(/(\d) kg\b/g, "$1 kilograms");
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(said);
    // Some voices never report the end; don't let that freeze a conversation.
    const giveUp = setTimeout(() => stopSpeaking(), 5000 + said.length * 120);
    const mine = {
      utterance, // kept, or Chrome can drop it before it finishes
      finish: (blocked: boolean) => {
        clearTimeout(giveUp);
        if (current === mine) current = null;
        resolve(blocked);
      },
    };
    current = mine;
    utterance.lang = english();
    utterance.onend = () => mine.finish(false);
    utterance.onerror = (e) => mine.finish(e.error === "not-allowed");
    window.speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking() {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  current?.finish(false);
}
