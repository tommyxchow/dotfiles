// When a skeleton shows and when it gives its place to the words.
// Run: node --test herdr-app/shared/skeleton.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style, text } from "../test/fake-host.mjs";

host.reset({ window: { platform: "macos", visible: true } });
const { Wait } = await loadMod("../shared/skeleton.js");

// A page whose words are there after `ms`, or never, and what it showed at each of `looks`.
function showed(ms, looks) {
  const real = Date.now,
    timers = [],
    wait = new Wait(),
    out = [];
  let now = 1000;
  const cx = { notify() {}, timer: { after: (ms, fn) => timers.push([now + ms, fn]) } },
    here = () => now >= 1000 + ms;
  Date.now = () => now;
  try {
    wait.start(cx, () => !here());
    for (; now <= 1000 + looks.at(-1); now += 10) {
      for (const due of timers.filter(([at]) => at <= now)) {
        timers.splice(timers.indexOf(due), 1);
        due[1](cx);
      }
      wait.look(here(), cx);
      if (looks.includes(now - 1000)) out.push([wait.bars, wait.words].join());
    }
  } finally {
    Date.now = real;
  }
  return out;
}

test("a skeleton shows only on a slow read, never flashes, and always gives way to the words", () => {
  assert.deepEqual(showed(300, [200, 600, 3000]), [",1", ",1", ",1"], "a quick read shows none");
  assert.deepEqual(showed(2000, [300, 700, 1900, 2100, 3000]), [",1", "1,0", "1,0", "0,1", ",1"]);
  assert.deepEqual(showed(410, [600, 800, 3000]), ["1,0", "0,1", ",1"], "once up it stays a moment");
  assert.deepEqual(showed(Infinity, [60_000]), ["1,0"]);
});

test("a piece that waited fades in over its bars, and can be drawn the whole time", () => {
  const timers = [],
    cx = { notify() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    wait = new Wait(),
    draw = () => wait.around("cpu", "words", () => "bars"),
    shows = () => [text(draw()), style(find(draw(), "cpu-words"), "opacity")];
  let here = false;
  const next = () => timers.shift()(cx);
  wait.start(cx, () => !here);
  assert.deepEqual(shows(), ["words", 1]);
  next();
  next();
  assert.deepEqual(shows(), ["wordsbars", 0]);
  here = true;
  wait.look(here, cx);
  next();
  assert.deepEqual(shows(), ["wordsbars", 1]);
  next();
  assert.deepEqual(shows(), ["words", 1]);
});
