// When a skeleton shows and when it gives its place to the words.
// Run: node --test herdr-app/shared/skeleton.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text } from "../test/fake-host.mjs";

host.reset({ window: { platform: "macos", visible: true } });
const { Wait, bar } = await loadMod("../shared/skeleton.js"),
  { Waits, codeLines } = await loadMod("../shared/waits.js"),
  { div } = await import("gpui-kit"),
  { h_flex } = await import("gpui-base"),
  t = { selected: "#333" };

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

// A wait taken as far as its bars, and `next` for each step after that.
function barsUp(wait) {
  const timers = [],
    cx = { notify() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    next = () => timers.shift()(cx);
  wait.start(cx, () => true);
  next();
  next();
  return { cx, next };
}

test("a bar has round ends whatever its height, so a title's and a line's are one shape", () => {
  for (const size of [11, 13, 16, 27]) {
    const drawn = findAll(bar(t, 100, size, 40), (n) => style(n, "bg"))[0];
    assert.ok(style(drawn, "rounded") * 2 >= style(drawn, "h"), `${size}px`);
  }
});

test("each bar goes to the length of its own words as they come, and keeps its name", () => {
  const wait = new Wait(),
    { cx, next } = barsUp(wait),
    widths = () => {
      const drawn = wait.layer("list", (come) =>
        h_flex().children([40, 70].map((px) => bar(t, come ? px : 120, 13, 20))),
      );
      return ["list-0", "list-1"].map((id) => style(find(drawn[0], id), "w"));
    };
  assert.deepEqual(widths(), [120, 120]);
  wait.look(true, cx);
  assert.deepEqual(widths(), [120, 120], "not before the fade");
  next();
  assert.deepEqual(widths(), [40, 70]);
});

test("a box keeps its height until its words show, goes to theirs once, and is let go", () => {
  const wait = new Wait(),
    { cx, next } = barsUp(wait),
    high = (px) => style(wait.box("card", div().id("card"), px), "h");
  assert.equal(high(180), undefined, "its own while it waits");
  wait.look(true, cx);
  assert.equal(high(undefined), 180, "held before what came was measured");
  assert.equal(high(90), 180);
  next();
  assert.equal(high(90), 90);
  next();
  assert.equal(high(90), undefined);
});

test("lines of code are as long as they're drawn, in a panel of any width", () => {
  assert.deepEqual(codeLines(["a = 1", "", "\tb()"]), [
    [0, 5],
    [0, 0],
    [2, 3],
  ]);
  assert.deepEqual(codeLines(["one two three"], 8), [
    [0, 7],
    [0, 5],
  ]);
  for (const wraps of [0, -5, NaN]) assert.ok(codeLines(["x".repeat(500)], wraps).length <= 7);
});
