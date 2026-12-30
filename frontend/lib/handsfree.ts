// The hands-free conversation: waiting for "Hello USECTA", then listening,
// thinking and speaking in turn until goodbye or silence. The microphone,
// speaker and assistant are passed in, so this can be tested without a browser.
import { findWake, interrupts, isGoodbye, isStop } from "./wake.ts";

export type HandsFreeState = "off" | "waiting" | "listening" | "thinking" | "speaking";

export const SILENCE_MS = 20_000;
const GREETING = "Hello. What would you like to know?";
const FAREWELL = "Goodbye.";

interface Session {
  cancel(): void;
}

export interface HandsFreeParts {
  /** On-device, keeps going. heard() gets each phrase; partial ones are marked. */
  listenLocally(on: { heard(text: string, partial?: boolean): void; ended(problem?: string): void }): Session;
  /** One phrase, then done(). "" means nothing was heard. */
  listenOnce(on: { done(text: string, problem?: string): void }): Session;
  /** Resolves when finished or stopped. */
  speak(text: string): Promise<void>;
  stopSpeaking(): void;
  /** Resolves with the words to read out. */
  ask(question: string): Promise<string>;
  onState(state: HandsFreeState): void;
  onProblem(problem: string): void;
  now(): number;
  pause(ms: number): Promise<void>;
}

export class HandsFree {
  state: HandsFreeState = "off";
  private parts: HandsFreeParts;
  private session: Session | null = null;
  private step = 0; // goes up with every change of state; anything older is ignored
  private lastHeard = 0;

  constructor(parts: HandsFreeParts) {
    this.parts = parts;
  }

  start() {
    if (this.state === "off") this.wait();
  }

  stop() {
    this.enter("off");
  }

  /** Back to waiting for the name (the panel was closed, or someone is typing). */
  sleep() {
    if (this.state !== "off" && this.state !== "waiting") this.wait();
  }

  /** Woken by the microphone button instead of the name. */
  wake() {
    if (this.state !== "off") this.listen(true);
  }

  private enter(state: HandsFreeState): number {
    this.step += 1;
    this.session?.cancel();
    this.session = null;
    if (this.state === "speaking") this.parts.stopSpeaking();
    this.state = state;
    this.parts.onState(state);
    return this.step;
  }

  private listenLocally(step: number, heard: (text: string, partial: boolean) => void) {
    this.session = this.parts.listenLocally({
      heard: (text, partial = false) => {
        if (step === this.step) heard(text, partial);
      },
      ended: async (problem) => {
        if (step !== this.step) return;
        if (problem) {
          this.parts.onProblem(problem);
          this.stop();
          return;
        }
        // Browsers end long sessions by themselves.
        await this.parts.pause(300);
        if (step === this.step) this.listenLocally(step, heard);
      },
    });
  }

  private wait() {
    const step = this.enter("waiting");
    this.listenLocally(step, (text, partial) => {
      const woken = partial ? null : findWake(text);
      if (!woken) return;
      if (woken.question) this.handle(woken.question);
      else this.say(GREETING, () => this.listen(true));
    });
  }

  private listen(fresh: boolean) {
    const step = this.enter("listening");
    if (fresh) this.lastHeard = this.parts.now();
    this.session = this.parts.listenOnce({
      done: async (text, problem) => {
        if (step !== this.step) return;
        if (problem) {
          this.parts.onProblem(problem);
          this.wait();
        } else if (text) {
          this.handle(text);
        } else if (this.parts.now() - this.lastHeard >= SILENCE_MS) {
          this.wait();
        } else {
          await this.parts.pause(200);
          if (step === this.step) this.listen(false);
        }
      },
    });
  }

  private async handle(text: string) {
    if (isGoodbye(text)) return this.say(FAREWELL, () => this.wait());
    if (isStop(text)) return this.listen(true);
    const step = this.enter("thinking");
    let reply: string;
    try {
      reply = await this.parts.ask(text);
    } catch (e) {
      reply = e instanceof Error ? e.message : "Something went wrong. Please try again.";
    }
    if (step === this.step) this.say(reply, () => this.listen(true));
  }

  private async say(text: string, then: () => void) {
    const step = this.enter("speaking");
    this.listenLocally(step, (heard) => {
      if (interrupts(heard, text)) this.listen(true);
    });
    await this.parts.speak(text);
    if (step === this.step) then();
  }
}
