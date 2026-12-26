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

test("behind another window it holds while the pointer moves over it, and lets go a second after, not once each second", (t) => {
  const was = host.state.window;
  t.after(() => (host.state.window = was));
  host.state.window = { ...was, active: false };
  const list = new HeldList();
  let went = 0;
  for (let ms = 0; ms <= 6000; ms += 100) {
    list.hold(true, START + ms);
    if (ms % 1000 === 500 && list.tick(START + ms + 50)) went++;
  }
  assert.equal(went, 0, "each time the whole page would be drawn");
  assert.equal(list.tick(START + 6900), false);
  assert.equal(list.tick(START + 7000), true, "a pointer left lying there");
  host.state.window = { ...was, active: true };
  list.hold(true, START);
  assert.equal(list.tick(START + 4900), false, "five in the one you're in");
  assert.equal(list.tick(START + 5000), true);
});
