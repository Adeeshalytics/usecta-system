import assert from "node:assert/strict";
import { test } from "node:test";
import { HandsFree, SILENCE_MS } from "../lib/handsfree.ts";

/** Fake microphone, speaker and assistant. Tests say things with heard() / wakeHeard(). */
function setup(over = {}) {
  const log = { states: [], asked: [], said: [], local: 0, online: 0, problems: [] };
  let local = null, online = null, finishSpeech = null, clock = 0;
  const hf = new HandsFree({
    listenLocally: (h) => { log.local++; local = h; return { cancel: () => { if (local === h) local = null; } }; },
    listenOnce: (h) => { log.online++; online = h; return { cancel: () => { if (online === h) online = null; } }; },
    speak: (text) => { log.said.push(text); return new Promise((r) => { finishSpeech = r; }); },
    stopSpeaking: () => finishSpeech?.(),
    ask: async (q) => { log.asked.push(q); return `answer to ${q}`; },
    onState: (s) => log.states.push(s),
    onProblem: (p) => log.problems.push(p),
    now: () => clock,
    pause: async () => {},
    ...over,
  });
  const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  return {
    hf, log, settle,
    wakeHeard: async (t) => { local?.heard(t); await settle(); },
    localEnded: async (p) => { local?.ended(p); await settle(); },
    heard: async (t, p) => { const h = online; online = null; h?.done(t, p); await settle(); },
    spoken: async () => { finishSpeech?.(); await settle(); },
    onlineOpen: () => !!online, localOpen: () => !!local,
    pass: (ms) => { clock += ms; },
  };
}

test("wake word, question, answer, then a follow-up without the name", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta");
  assert.equal(s.hf.state, "speaking"); // greeting
  await s.spoken();
  assert.equal(s.hf.state, "listening");
  await s.heard("lowest price for prednisolone");
  assert.equal(s.hf.state, "speaking");
  await s.spoken();
  await s.heard("and who was second");
  assert.deepEqual(s.log.asked, ["lowest price for prednisolone", "and who was second"]);
});

test("a question in the same breath skips the greeting", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta when does SPMC 3 close");
  assert.deepEqual(s.log.asked, ["when does SPMC 3 close"]);
  assert.deepEqual(s.log.said, ["answer to when does SPMC 3 close"]);
});

test("nothing goes online while waiting", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("we should bid lower on lactose");
  assert.equal(s.hf.state, "waiting");
  assert.equal(s.log.online, 0);
  assert.deepEqual(s.log.asked, []);
});

test("goodbye goes back to waiting", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta");
  await s.spoken();
  await s.heard("thank you");
  await s.spoken();
  assert.equal(s.hf.state, "waiting");
  assert.deepEqual(s.log.asked, []);
  assert.ok(s.localOpen() && !s.onlineOpen());
});

test("silence goes back to waiting, but not before the time is up", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta");
  await s.spoken();
  s.pass(SILENCE_MS - 1);
  await s.heard("");
  assert.equal(s.hf.state, "listening");
  s.pass(1);
  await s.heard("");
  assert.equal(s.hf.state, "waiting");
});

test("stop cuts the answer short and listens again", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta when does it close");
  assert.equal(s.hf.state, "speaking");
  await s.wakeHeard("the tender closes on stop");
  assert.equal(s.hf.state, "listening");
});

test("its own voice saying stop does not cut it off", async () => {
  const s = setup({ ask: async () => "They will stop accepting bids at 10." });
  s.hf.start();
  await s.wakeHeard("hello usecta when does it close");
  await s.wakeHeard("they will stop");
  assert.equal(s.hf.state, "speaking");
});

test("a failed question is spoken and the conversation goes on", async () => {
  const s = setup({ ask: async () => { throw new Error("The assistant is busy."); } });
  s.hf.start();
  await s.wakeHeard("hello usecta when does it close");
  assert.deepEqual(s.log.said, ["The assistant is busy."]);
  await s.spoken();
  assert.equal(s.hf.state, "listening");
});

test("switching off mid-question drops the late answer", async () => {
  let reply;
  const s = setup({ ask: () => new Promise((r) => { reply = r; }) });
  s.hf.start();
  await s.wakeHeard("hello usecta when does it close");
  s.hf.stop();
  reply("late");
  await s.settle();
  assert.equal(s.hf.state, "off");
  assert.deepEqual(s.log.said, []);
  assert.ok(!s.localOpen() && !s.onlineOpen());
});

test("closing the panel returns to waiting", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta");
  await s.spoken();
  s.hf.sleep();
  assert.equal(s.hf.state, "waiting");
  assert.ok(s.localOpen() && !s.onlineOpen());
});

test("listening resumes when the browser ends it, but a blocked microphone turns it off", async () => {
  const s = setup();
  s.hf.start();
  await s.localEnded();
  assert.equal(s.log.local, 2);
  await s.localEnded("Microphone blocked");
  assert.equal(s.hf.state, "off");
  assert.deepEqual(s.log.problems, ["Microphone blocked"]);
});

test("a microphone problem while awake is reported, not retried for ever", async () => {
  const s = setup();
  s.hf.start();
  await s.wakeHeard("hello usecta");
  await s.spoken();
  await s.heard("", "Voice needs an internet connection.");
  assert.equal(s.hf.state, "waiting");
  assert.deepEqual(s.log.problems, ["Voice needs an internet connection."]);
});
