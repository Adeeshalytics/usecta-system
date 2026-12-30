import assert from "node:assert/strict";
import { test } from "node:test";
import { pickVoice, samples, sayable, sentences } from "../lib/voice.ts";

const v = (name, lang) => ({ name, lang });

test("the most natural British man is chosen", () => {
  const david = v("Microsoft David - English (United States)", "en-US");
  const ryan = v("Microsoft Ryan Online (Natural) - English (United Kingdom)", "en-GB");
  const google = v("Google UK English Male", "en-GB");
  const female = v("Google UK English Female", "en-GB");
  const hazel = v("Microsoft Hazel - English (Great Britain)", "en-GB");
  assert.equal(pickVoice([david, female, google, ryan]), ryan);
  assert.equal(pickVoice([david, female, google]), google);
  assert.equal(pickVoice([david, hazel]), hazel);
  assert.equal(pickVoice([v("Google français", "fr-FR"), david]), david);
  assert.equal(pickVoice([]), undefined);
});

test("references, money and weights are said in words", () => {
  assert.equal(sayable("SPMC/03/2026 needs 300 kg at USD 196.90."), "SPMC 3 of 2026 needs 300 kilograms at 196.90 US dollars.");
});

test("sentences are split without breaking prices", () => {
  assert.deepEqual(sentences("It was 196.90 US dollars. The trader was X. Ask me more?"), [
    "It was 196.90 US dollars.", "The trader was X.", "Ask me more?"]);
  assert.deepEqual(sentences("No full stop"), ["No full stop"]);
});

test("sound split in the middle of a sample is joined up", () => {
  const next = samples();
  const all = [0x00, 0x40, 0x00, 0xc0, 0xff, 0x7f]; // 0.5, -0.5, almost 1
  const got = [...next(Uint8Array.from(all.slice(0, 1))), ...next(Uint8Array.from(all.slice(1, 4))), ...next(Uint8Array.from(all.slice(4)))];
  assert.deepEqual(got.slice(0, 2), [0.5, -0.5]);
  assert.equal(got.length, 3);
  assert.ok(got[2] > 0.99 && got[2] < 1);
});
