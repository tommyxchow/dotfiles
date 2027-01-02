// Which tab a row shows as open between a press and what it opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";
const { TabAhead } = await loadMod("../shared/tab-ahead.js");

const KEYS = ["a", "b", "c"];
function row(t) {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const ahead = new TabAhead(),
    sent = [],
    waits = [],
    cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ ms, fn }) } };
  ahead.on(KEYS, "a");
  return { ahead, sent, waits, press: (key, wait = 32) => ahead.go(key, () => sent.push(key), wait, cx) };
}

test("the tab pressed shows as open at once, and stays so until it is", (t) => {
  const { ahead, press, sent } = row(t);
  press("b", 0);
  assert.deepEqual(sent, ["b"]);
  assert.equal(ahead.on(KEYS, "a"), "b");
  assert.equal(ahead.on(KEYS, "b"), "b");
  assert.equal(ahead.on(KEYS, "a"), "a", "and then the row says what's open again");
});
test("of quick presses only the last is sent, also when its timer is lost", (t) => {
  const { ahead, press, sent, waits } = row(t);
  press("b");
  press("c");
  waits[0].fn();
  assert.deepEqual(sent, []);
  t.mock.timers.tick(300);
  ahead.look();
  for (const { ms, fn } of waits) if (ms === 32) fn();
  assert.deepEqual(sent, ["c"]);
});
test("another tab that opens meanwhile wins, and so does what's open when the one pressed never comes", (t) => {
  const { ahead, press } = row(t);
  press("b", 0);
  assert.equal(ahead.on(KEYS, "c"), "c");
  press("b", 0);
  t.mock.timers.tick(2000);
  assert.equal(ahead.on(KEYS, "c"), "c");
  press("b", 0);
  assert.equal(ahead.on(["a", "c"], "a"), "a", "a tab that closed");
});
