import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { Nods } = await loadMod("tc-side/nods.js");
const { DOZES } = await import("../../shared/figure.js");
const { STARTS_MS } = await loadMod("tc-side/calm-order.js");

test("one that waits sleeps after five minutes, and is drawn next at that moment", () => {
  const nods = new Nods();
  assert.equal(nods.due, null);
  nods.look("a", true, null, 1000);
  nods.look("a", true, null, 1000 + DOZES - 1);
  assert.equal(nods.sleeps("a"), false);
  assert.equal(nods.due, 1000 + DOZES);
  nods.look("a", true, null, 1000 + DOZES);
  assert.equal(nods.sleeps("a"), true);
  assert.equal(nods.since("a"), 1000);
  assert.equal(nods.due, null, "nothing left to draw for");
});

test("one that's gone while it waits asks for no more draws", () => {
  const nods = new Nods();
  nods.look("a", true, null, 1000);
  nods.look("b", true, null, 2000);
  nods.round(() => nods.look("b", true, null, 3000), true);
  assert.equal(nods.due, 1000 + DOZES, "not while Herdr loads, when it only isn't there yet");
  nods.round(() => nods.look("b", true, null, 3000));
  assert.equal(nods.due, 2000 + DOZES);
});

test("a word it says while it waits wakes it, and it goes on sleeping, but work of its own starts the count again", () => {
  const nods = new Nods(),
    asleep = DOZES + 1;
  nods.look("a", true, 1, asleep);
  nods.look("a", false, null, asleep);
  assert.equal(nods.sleeps("a"), false);
  assert.equal(nods.due, null);
  nods.look("a", true, null, asleep + STARTS_MS - 1);
  assert.equal(nods.sleeps("a"), true);
  nods.look("a", false, null, asleep + 60_000);
  nods.look("a", true, null, asleep + 60_000 + STARTS_MS);
  assert.equal(nods.sleeps("a"), false);
});
