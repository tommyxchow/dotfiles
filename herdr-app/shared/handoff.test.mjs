import assert from "node:assert/strict";
import { test } from "node:test";
import { isSwapping, SWAP_MS } from "./handoff.js";

test("an engine is on its way out from when it's handed over, with memory to fill or without, and not for good", (t) => {
  t.after(() => delete globalThis.tcEngine);
  for (const [engine, is] of [
    [undefined, false],
    [{ held: [] }, false],
    [{ held: [1] }, true],
    [{ held: [], ownAt: Date.now() }, true],
    [{ held: [], ownAt: Date.now() - SWAP_MS - 1 }, false], // No fresh one came.
  ]) {
    globalThis.tcEngine = engine;
    assert.equal(isSwapping(), is, JSON.stringify(engine));
  }
});
