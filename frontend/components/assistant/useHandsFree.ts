import { useCallback, useEffect, useRef, useState } from "react";
import { HandsFree, type HandsFreeState } from "@/lib/handsfree";
import { NOTHING_HEARD, canListenLocally, listen, listenLocally, prepareLocalListening, speak, stopSpeaking } from "@/lib/speech";

const PREFERENCE = "usecta_hands_free"; // "on" for this computer
const LOCK = "usecta-hands-free";

export type HandsFreeSetup =
  | "off"
  | "preparing" // checking or downloading the language pack
  | "needs-click"
  | "other-tab" // another portal tab is the one listening
  | "on";

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(PREFERENCE, "on");
    else localStorage.removeItem(PREFERENCE);
  } catch {
    /* storage blocked: lasts until the page is reloaded */
  }
}

interface Options {
  /** Ask the assistant; resolves with the words to read out. */
  ask(question: string): Promise<string>;
  aloud(): boolean;
  onHeard(text: string): void;
}

/** "Hello USECTA" and spoken conversation. See lib/handsfree.ts for the rules. */
export function useHandsFree(options: Options) {
  const [supported, setSupported] = useState(false);
  const [setup, setSetup] = useState<HandsFreeSetup>("off");
  const [state, setState] = useState<HandsFreeState>("off");
  const [problem, setProblem] = useState("");
  const [muted, setMuted] = useState(false); // the browser wants one click before speech
  const latest = useRef(options);
  latest.current = options;
  const engine = useRef<HandsFree | null>(null);
  const running = useRef<AbortController | null>(null);

  const turnOff = useCallback((forget: boolean) => {
    running.current?.abort();
    running.current = null;
    engine.current?.stop();
    engine.current = null;
    setSetup("off");
    setState("off");
    setMuted(false);
    if (forget) remember(false);
  }, []);

  const turnOn = useCallback(async () => {
    running.current?.abort();
    const run = new AbortController();
    running.current = run;
    setProblem("");
    setSetup("preparing");
    let ready: Awaited<ReturnType<typeof prepareLocalListening>>;
    try {
      ready = await prepareLocalListening();
    } catch {
      ready = "unavailable";
    }
    if (run.signal.aborted) return;
    if (ready === "needs-click") {
      setSetup("needs-click");
      return;
    }
    if (ready === "unavailable") {
      turnOff(true);
      setProblem("This browser can't listen for “Hello USECTA” on the device. Use an up-to-date Chrome on a computer.");
      return;
    }
    remember(true);
    const begin = () => {
      if (run.signal.aborted) return;
      setSetup("on");
      engine.current = new HandsFree({
        listenLocally,
        listenOnce: ({ done }) =>
          listen(
            (text) => latest.current.onHeard(text),
            (text, why) => {
              latest.current.onHeard("");
              done(text, why === NOTHING_HEARD ? undefined : why);
            }
          ),
        speak: async (text) => {
          if (latest.current.aloud()) setMuted(await speak(text));
        },
        stopSpeaking,
        ask: (q) => latest.current.ask(q),
        onState: (s) => {
          if (s !== "off" && s !== "waiting") setProblem("");
          setState(s);
          if (s === "off" && !run.signal.aborted) turnOff(true); // the microphone was refused
        },
        onProblem: setProblem,
        now: () => Date.now(),
        pause: (ms) => new Promise((r) => setTimeout(r, ms)),
      });
      engine.current.start();
    };
    if (!navigator.locks) return begin();
    setSetup("other-tab"); // until this tab holds the lock, normally at once
    navigator.locks
      .request(LOCK, { signal: run.signal }, () => {
        begin();
        return new Promise<void>((release) => run.signal.addEventListener("abort", () => release()));
      })
      .catch(() => {
        /* turned off while waiting for the other tab */
      });
  }, [turnOff]);

  useEffect(() => {
    const ok = canListenLocally();
    setSupported(ok);
    try {
      if (ok && localStorage.getItem(PREFERENCE) === "on") turnOn();
    } catch {
      /* storage blocked */
    }
    return () => turnOff(false);
  }, [turnOn, turnOff]);

  // Any click or key gives the browser the go-ahead it was waiting for.
  useEffect(() => {
    if (setup !== "needs-click" && !muted) return;
    const go = () => {
      setMuted(false);
      if (setup === "needs-click") turnOn();
    };
    window.addEventListener("pointerup", go, { once: true });
    window.addEventListener("keyup", go, { once: true });
    return () => {
      window.removeEventListener("pointerup", go);
      window.removeEventListener("keyup", go);
    };
  }, [setup, muted, turnOn]);

  return {
    supported,
    setup,
    state,
    problem,
    muted,
    awake: state === "listening" || state === "thinking" || state === "speaking",
    turnOn,
    turnOff: useCallback(() => turnOff(true), [turnOff]),
    wake: useCallback(() => engine.current?.wake(), []),
    sleep: useCallback(() => engine.current?.sleep(), []),
  };
}
