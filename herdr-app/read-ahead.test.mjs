import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readAhead } from "./read-ahead.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

// How it ends and after how long, with a sidebar that says it began and that it's done after so many ms.
async function asked({ began = Infinity, done = Infinity, open = true, of = { "tc-side": ["a.js"] } } = {}) {
  const app = tempFolder("read-ahead-"),
    ask = join(app, "panel-pieces-ask.json"),
    start = 1_000_000;
  let now = start,
    seen = null;
  const rest = async (ms) => {
    now += ms;
    seen ??= existsSync(ask) ? JSON.parse(readFileSync(ask, "utf8")) : null;
    if (now - start >= began)
      writeFileSync(
        join(app, "panel-pieces.json"),
        JSON.stringify({ at: seen.at, done: now - start >= done, on: ["tc-side"] }),
      );
  };
  const read = await readAhead(app, of, { open: async () => open, rest, clock: () => now });
  assert.ok(!existsSync(ask), "the ask is gone once it ends");
  return { read, took: now - start, seen };
}

test("an install waits until the panels on screen have read the new code", async () => {
  const { read, took, seen } = await asked({ began: 1800, done: 6000 });
  assert.deepEqual([read, took], [["tc-side"], 6000]);
  assert.deepEqual(seen.of, { "tc-side": ["a.js"] });
});

test("and goes on without that where nobody answers, it takes too long, no window is open or no code is new", async () => {
  assert.deepEqual(await asked().then(({ read, took }) => [read, took]), [[], 5000]);
  assert.deepEqual(await asked({ began: 1000 }).then(({ read, took }) => [read, took]), [["tc-side"], 20_000]);
  assert.deepEqual(await asked({ open: false }), { read: [], took: 0, seen: null });
  assert.deepEqual(await asked({ of: {} }), { read: [], took: 0, seen: null });
});
