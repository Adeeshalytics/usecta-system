import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { forget, load, peek } from "../lib/cache.ts";

beforeEach(forget);

test("a page you come back to has its last answer straight away", async () => {
  assert.equal(peek("tenders"), undefined);
  assert.deepEqual(await load("tenders", async () => ["SPMC/01/2026"]), ["SPMC/01/2026"]);
  assert.deepEqual(peek("tenders"), ["SPMC/01/2026"]);
  assert.equal(peek("tenders?status=closed"), undefined);
});

test("coming back always asks again, so a change is picked up", async () => {
  await load("tenders", async () => ["old"]);
  await load("tenders", async () => ["new"]);
  assert.deepEqual(peek("tenders"), ["new"]);
});

test("a failed refresh keeps the last answer and still reports the error", async () => {
  await load("tenders", async () => ["kept"]);
  await assert.rejects(load("tenders", async () => { throw new Error("offline"); }), /offline/);
  assert.deepEqual(peek("tenders"), ["kept"]);
});

test("a slow older answer never replaces a newer one", async () => {
  let finishOld;
  const old = load("tenders", () => new Promise((r) => (finishOld = r)));
  await load("tenders", async () => ["new"]);
  finishOld(["old"]);
  await old;
  assert.deepEqual(peek("tenders"), ["new"]);
});

test("signing out forgets everything, including answers still on their way", async () => {
  let finish;
  await load("bids", async () => ["private"]);
  const late = load("tenders", () => new Promise((r) => (finish = r)));
  forget();
  finish(["private"]);
  await late;
  assert.equal(peek("bids"), undefined);
  assert.equal(peek("tenders"), undefined);
});
