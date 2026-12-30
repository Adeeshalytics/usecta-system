import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The live server is short of memory while it builds, and downloads during the
// build have timed out and stopped an update (30 Dec 2026).
test("building the portal downloads no fonts", () => {
  for (const file of ["app/layout.tsx", "app/globals.css", "app/fonts.css"]) {
    assert.doesNotMatch(read(file), /next\/font\/google|fonts\.(googleapis|gstatic)\.com/, file);
  }
});

test("every font the pages ask for is in the project, and none is left over", () => {
  const asked = [...(read("app/fonts.css") + read("app/layout.tsx")).matchAll(/\/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]);
  assert.ok(asked.length > 2);
  for (const file of asked) assert.ok(existsSync(new URL(`../public/fonts/${file}`, import.meta.url)), file);
  const kept = readdirSync(new URL("../public/fonts/", import.meta.url)).filter((f) => f.endsWith(".woff2"));
  assert.deepEqual(kept.sort(), [...new Set(asked)].sort());
});
