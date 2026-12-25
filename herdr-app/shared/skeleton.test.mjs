// When a skeleton shows and when it gives its place to the words.
// Run: node --test herdr-app/shared/skeleton.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style, text } from "../test/fake-host.mjs";

host.reset({ window: { platform: "macos", visible: true } });
const { Wait } = await loadMod("../shared/skeleton.js"),
  { Waits } = await loadMod("../shared/waits.js");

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

test("a place that waits again shows bars each time, and none for a quick read between", () => {
  const timers = [],
    cx = { notify() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    waits = new Waits(),
    drawn = (waiting) => text(waits.look(waiting, cx).over("list", "rows", () => "bars")),
    next = () => timers.shift()(cx);
  for (const time of ["first", "second"]) {
    assert.equal(drawn(true), "rows", time);
    next();
    next();
    assert.equal(drawn(true), "rowsbars", time);
    drawn(false);
    next();
    assert.equal(
      style(
        find(
          waits.over("list", "rows", () => "bars"),
          "list-words",
        ),
        "opacity",
      ),
      1,
    );
    next();
    assert.equal(drawn(false), "rows", time);
  }
  drawn(true);
  drawn(false); // It came before the bars did.
  next();
  assert.equal(drawn(false), "rows");
  assert.equal(timers.length, 0, "and nothing goes on after it");
});

test("bars that came up while their place was off screen aren't what it starts with later", () => {
  const real = Date.now,
    timers = [],
    cx = { notify() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    drawn = (waits, waiting) => text(waits.look(waiting, cx).over("list", "rows", () => "bars"));
  let now = 1000;
  Date.now = () => now;
  try {
    const waits = new Waits();
    assert.equal(drawn(waits, true), "rows");
    now += 400;
    for (const due of timers.splice(0)) due(cx); // Nothing draws it from here on.
    for (const due of timers.splice(0)) due(cx);
    now += 5000;
    assert.equal(drawn(waits, false), "rows", "what's there now is there at once");
    assert.equal(waits.wait, null);
  } finally {
    Date.now = real;
  }
});

test("Herdr's own check, which counts a timer left going as a fault, gets none", () => {
  host.reset({ checking: true });
  const timers = [];
  new Wait().start({ timer: { after: (...one) => timers.push(one) } }, () => true);
  assert.equal(timers.length, 0);
  host.reset();
});

test("bars that have been up for long hold still, since a pulse redraws the page for as long as it runs", () => {
  const wait = Object.assign(new Wait(), { bars: 1 }),
    pulse = () => style(find(wait.layer("list", () => "bars")[0], "list-pulse"), "loop");
  assert.ok(pulse());
  wait.calm = true;
  assert.equal(pulse(), undefined);
});
