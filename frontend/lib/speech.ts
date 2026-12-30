// Listening uses the browser's own speech recognition (Chrome and Edge), which may
// be processed online by the browser's maker; nothing is recorded by the portal.
import { assistantVoice } from "./assistant";
import { pickVoice, samples, sayable, sentences } from "./voice";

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

// ---- Speaking: the portal's natural voice, or the browser's best one without it.

let current: { stop(): void } | null = null;

/** Read text aloud. Resolves when finished or stopped; true means the browser
 *  refused because nobody has clicked on the page yet. */
export async function speak(text: string): Promise<boolean> {
  stopSpeaking();
  const said = sayable(text);
  if (!said) return false;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return true;
  const stopping = new AbortController();
  const mine = { stop: () => stopping.abort() };
  current = mine;
  const spoken = await naturalVoice(said, stopping.signal);
  const blocked = !spoken && !stopping.signal.aborted && (await browserVoice(said, stopping.signal));
  if (current === mine) current = null;
  return blocked;
}

export function stopSpeaking() {
  current?.stop();
  current = null;
}

const FIRST_SOUND_MS = 8000; // longer than this and the browser's voice takes over

/** False when there was nothing to play. */
async function naturalVoice(text: string, stop: AbortSignal): Promise<boolean> {
  const giveUp = new AbortController();
  stop.addEventListener("abort", () => giveUp.abort());
  const late = setTimeout(() => giveUp.abort(), FIRST_SOUND_MS);
  let sound: AudioContext | undefined;
  try {
    const body = await assistantVoice(text, giveUp.signal);
    if (!body) return false;
    sound = new AudioContext({ sampleRate: 24000 });
    const reader = body.getReader();
    const decode = samples();
    let until = 0; // when the sound queued so far runs out
    try {
      for (let piece = await reader.read(); !piece.done; piece = await reader.read()) {
        clearTimeout(late);
        const data = decode(piece.value);
        if (!data.length) continue;
        const buffer = sound.createBuffer(1, data.length, 24000);
        buffer.getChannelData(0).set(data);
        const source = sound.createBufferSource();
        source.buffer = buffer;
        source.connect(sound.destination);
        // A short lead at the start, or after a gap, keeps it from stuttering.
        if (until < sound.currentTime) until = sound.currentTime + 0.15;
        source.start(until);
        until += buffer.duration;
      }
    } catch {
      // Cut off part-way: finish what has arrived rather than start again.
    }
    if (!until) return false;
    await wait((until - sound.currentTime) * 1000 + 50, stop);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(late);
    sound?.close();
  }
}

const wait = (ms: number, stop: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (stop.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    stop.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Browsers load their voices in the background; the list can start empty. */
async function browserVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  for (let tries = 0; tries < 5 && !synth.getVoices().length; tries++) await new Promise((r) => setTimeout(r, 100));
  return synth.getVoices();
}

async function browserVoice(text: string, stop: AbortSignal): Promise<boolean> {
  if (!canSpeak()) return false;
  const voice = pickVoice(await browserVoices());
  if (stop.aborted) return false;
  return new Promise((resolve) => {
    // One sentence at a time: Chrome cuts off its online voices after about 15 seconds.
    const parts = sentences(text).map((s) => new SpeechSynthesisUtterance(s));
    const finish = (blocked: boolean) => {
      clearTimeout(giveUp);
      window.speechSynthesis.cancel();
      parts.length = 0; // held until now, or Chrome can drop them before they finish
      resolve(blocked);
    };
    // Some voices never report the end; don't let that freeze a conversation.
    const giveUp = setTimeout(() => finish(false), 5000 + text.length * 120);
    stop.addEventListener("abort", () => finish(false));
    parts.forEach((part, i) => {
      part.lang = voice?.lang ?? "en-GB";
      if (voice) part.voice = voice;
      if (i === parts.length - 1) part.onend = () => finish(false);
      part.onerror = (e) => finish(e.error === "not-allowed");
    });
    [...parts].forEach((part) => window.speechSynthesis.speak(part));
  });
}
