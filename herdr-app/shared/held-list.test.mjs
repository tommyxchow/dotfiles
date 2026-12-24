// A list that holds still under the pointer, for five seconds at most and once a look (held-list.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { HeldList } = await loadMod("../shared/held-list.js");
const START = 1_800_000_000_000;

// A pointer that goes on moving over the list, on a clock that only a wait moves.
const moving = (t) => {
  let now = START;
  t.mock.method(Date, "now", () => now);
  const list = new HeldList(),
    sleep = async (ms) => {
      now += ms;
      list.hold(true);
    };
  list.hold(true);
  return { list, cx: { sleep }, sleep, gone: () => now - START };
};

test("what a look found waits five seconds at most under a pointer that goes on moving, and not at all with none there", async (t) => {
  const { list, cx, gone } = moving(t);
  await list.settles(cx);
  assert.equal(gone(), 5000);
  list.drop();
  await list.settles(cx);
  assert.equal(gone(), 5000);
});

test("a look that waited before it began doesn't wait again once it's done, and the next one does", async (t) => {
  const { list, cx, sleep, gone } = moving(t);
  while (list.waits(true)) await sleep(1000);
  assert.equal(gone(), 5000);
  list.waits(false); // Asked each second while it's under way.
  await list.settles(cx);
  assert.equal(gone(), 5000);
  list.drop();
  assert.equal(list.waits(true), false);
  list.hold(true);
  await list.settles(cx);
  assert.equal(gone(), 10000);
});

test("a wait ends once nothing wants what was found", async (t) => {
  const { list, cx, gone } = moving(t);
  await list.settles(cx, () => gone() < 300);
  assert.equal(gone(), 300);
});
