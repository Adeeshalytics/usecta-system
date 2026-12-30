// The browser's own speech features (Chrome and Edge). Recognition may be
// processed online by the browser's maker; nothing is recorded by the portal.

interface RecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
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
  let problem: string | undefined;
  let cancelled = false;
  rec.lang = english();
  rec.interimResults = true;
  rec.onresult = (e) => {
    heard = Array.from(e.results).map((r) => r[0].transcript).join(" ").trim();
    onHeard(heard);
  };
  rec.onerror = (e) => {
    problem = PROBLEMS[e.error] ?? "Voice didn't work this time. Please try again or type.";
  };
  rec.onend = () => {
    if (!cancelled) onDone(problem ? "" : heard, problem);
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

export function speak(text: string) {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  // Say "3 of 2026", not "slash", and full words for currency and weight.
  const said = text
    .replace(/\b([A-Z]{2,})\/0*(\d+)\/(\d{4})\b/g, "$1 $2 of $3")
    .replace(/\bUSD ([\d,.]*\d)/g, "$1 US dollars")
    .replace(/\bLKR ([\d,.]*\d)/g, "$1 rupees")
    .replace(/(\d) kg\b/g, "$1 kilograms");
  const utterance = new SpeechSynthesisUtterance(said);
  utterance.lang = english();
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
