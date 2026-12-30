import assert from "node:assert/strict";
import { test } from "node:test";
import { findWake, isGoodbye, isStop } from "../lib/wake.ts";

test("the name is recognised however it is transcribed", () => {
  for (const said of ["Hello USECTA", "hello usecta.", "hey U Secta", "hello you sector", "Hello, use sector", "hi usekta", "hello U.S. ecta", "so hello usecta"])
    assert.deepEqual(findWake(said), { question: "" }, said);
});

test("a question in the same breath is kept as said", () => {
  assert.deepEqual(findWake("Hello USECTA, when does SPMC 3 2026 close?"), { question: "when does SPMC 3 2026 close?" });
  assert.deepEqual(findWake("hello you sector what is the lowest price"), { question: "what is the lowest price" });
});

test("ordinary office talk does not wake it", () => {
  for (const said of ["", "hello", "hello doctor", "hello everyone", "hello you see the tender", "hi yesterday we sent it",
    "send it to usecta today", "hello how are you", "the USECTA bid was lowest", "hello is that Suwin"])
    assert.equal(findWake(said), null, said);
});

test("stop and goodbye count only when they are the whole message", () => {
  for (const said of ["stop", "Stop.", "stop it", "usecta stop", "okay stop"]) assert.ok(isStop(said), said);
  for (const said of ["thank you", "Thanks!", "goodbye", "thank you usecta", "okay thank you", "that's all", "bye bye"]) assert.ok(isGoodbye(said), said);
  for (const said of ["thank you and who was second", "when did bidding stop", "is that all the bids"]) {
    assert.ok(!isStop(said), said);
    assert.ok(!isGoodbye(said), said);
  }
});
