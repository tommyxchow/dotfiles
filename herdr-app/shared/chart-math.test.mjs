import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dotAt,
  dotsIn,
  namedOf,
  nearestSlot,
  onLog,
  scaleTicks,
  seriesLayout,
  seriesSlots,
  slotsIn,
  stackOf,
  standsTo,
  strengthOf,
  weeksUsual,
} from "./chart-math.js";

test("the same bar in adjacent charts stays the same height when only one has room for numbers", () => {
  const chart = { kind: "bar", scale: { low: 0, high: 1080 }, names: ["Mon", "Tue"], parts: [{ values: [540, 1080] }] };
  const direct = seriesLayout(chart, 640, 160);
  const dense = seriesLayout(
    { ...chart, names: Array(80).fill("Tue"), parts: [{ values: Array(80).fill(1080) }] },
    640,
    160,
  );
  assert.equal(direct.ticks.length, 0);
  assert.equal(dense.values.length, 0);
  assert.equal(direct.bars[0][1].h, dense.bars[0][0].h);
  assert.equal(direct.y(0), dense.y(0));
});

test("zero, fractions and either sign have a readable axis through zero", () => {
  for (const [low, high] of [
    [0, 0],
    [-6, 0],
    [0, 0.0002],
    [-0.04, 0.01],
    [-0.01, 503],
  ]) {
    const ticks = scaleTicks({ low, high });
    assert.ok(ticks.length >= 2 && ticks.length <= 8);
    assert.ok(ticks.some((tick) => tick.value === 0));
    assert.ok(ticks[0].value <= low && ticks.at(-1).value >= high);
    assert.equal(ticks[0].at, 0);
    assert.equal(ticks.at(-1).at, 1);
  }
});

test("the middle of every bar and line point picks that row, including at subpixel widths", () => {
  for (const n of [2, 12, 413, 5000])
    for (const line of [false, true]) {
      const slots = seriesSlots(n, 600, line);
      for (const [i, { x, w }] of slots.entries()) assert.equal(nearestSlot(slots, x + w / 2), i);
      assert.equal(nearestSlot(slots, 0), 0);
      assert.equal(nearestSlot(slots, 600), n - 1);
    }
});

test("the two edges of a bar still pick its own row after rounding to pixels", () => {
  for (const n of [174, 200]) {
    const slots = seriesSlots(n, 640, false);
    for (const [i, { x, w }] of slots.entries()) {
      assert.equal(nearestSlot(slots, x + 0.25), i);
      assert.equal(nearestSlot(slots, x + w - 0.25), i);
    }
  }
});

test("columns are on whole pixels, start at the left and end where the room does", () => {
  for (const [n, room, apart] of [
    [7, 551, 14],
    [30, 551, 3],
    [31, 900, 4],
    [1, 80, 10],
  ]) {
    const slots = slotsIn(n, room, apart);
    assert.equal(slots.length, n);
    assert.equal(slots[0].x, 0);
    assert.equal(slots.at(-1).x + slots.at(-1).w, n > 1 ? room : slots[0].w);
    for (const { x, w } of slots) assert.ok(Number.isInteger(x) && Number.isInteger(w) && w > 0);
    for (let i = 1; i < n; i++) assert.ok(slots[i].x > slots[i - 1].x + slots[i - 1].w, "never touching");
  }
});

test("more columns than there are pixels for still have a pixel each", () => {
  assert.ok(slotsIn(60, 100, 3).every(({ w }) => w >= 1));
});

test("a stack is as tall as its sum, and what's there shows", () => {
  assert.deepEqual(stackOf([33, 33, 34], 100, 100), [33, 33, 34]);
  const parts = [10.4, 10.4, 10.4, 10.4],
    sum = parts.reduce((a, b) => a + b);
  assert.equal(
    stackOf(parts, 100, 100).reduce((a, b) => a + b),
    Math.round(sum),
  );
  assert.deepEqual(stackOf([500, 0.1, 0], 100, 1000), [49, 1, 0]);
  assert.deepEqual(stackOf([0, 0], 100, 10), [0, 0]);
  assert.deepEqual(stackOf([1, 2], 100, 0), [0, 0]);
});

test("a tiny part at the top of a full column doesn't push it past the chart", () => {
  const stack = stackOf([999, 0.5, 0.5], 100, 1000);
  assert.ok(stack.reduce((a, b) => a + b) <= 100, `${stack}`);
  assert.ok(stack.every((h) => h >= 1));
});

test("what most weeks were, once there are enough of them", () => {
  assert.equal(weeksUsual([1, 2, 3]), null);
  const weeks = [50, 10, 40, 20, 30],
    usual = weeksUsual(weeks);
  assert.deepEqual(usual, { low: 20, mid: 30, high: 40 });
  assert.deepEqual(weeks, [50, 10, 40, 20, 30], "the list it's given stays in its order");
  assert.equal(standsTo(41, usual), "more");
  assert.equal(standsTo(19, usual), "less");
  assert.equal(standsTo(40, usual), "usual");
  assert.equal(standsTo(40, null), null);
});

test("each doubling gets as much room, and what's off the scale stays at its end", () => {
  assert.equal(onLog(10, 10, 1000), 0);
  assert.equal(onLog(1000, 10, 1000), 1);
  assert.ok(Math.abs(onLog(100, 10, 1000) - 0.5) < 1e-9);
  assert.equal(onLog(5, 10, 1000), 0);
  assert.equal(onLog(5000, 10, 1000), 1);
  assert.equal(onLog(0, 10, 1000), 0);
});

test("dots stay in their column and never lie over each other", () => {
  const shares = Array.from({ length: 100 }, (_, i) => 0.4 + (i % 10) / 100),
    room = { w: 60, tall: 150, dot: 4 },
    dots = dotsIn(shares, room);
  for (const { x, y } of dots) assert.ok(x >= 0 && x + 4 <= 60 && y >= 0 && y + 4 <= 150);
  for (const [i, a] of dots.entries())
    for (const b of dots.slice(i + 1))
      assert.ok(Math.abs(a.x - b.x) >= 4 || Math.abs(a.y - b.y) >= 4, `${JSON.stringify([a, b])}`);
  assert.equal(dotsIn([0.2, 0.5, 0.5, 0.9], room).length, 4, "each has one where there's room");
});

test("the slowest and the quickest of a day are both in sight and apart", () => {
  for (const tall of [150, 151, 152, 153, 154, 170, 240]) {
    const dots = dotsIn([0, 0.01, 0.02, 0.03, 0.04, 1], { w: 4, tall, dot: 4 }),
      ys = dots.map(({ y }) => y).toSorted((a, b) => a - b);
    assert.ok(ys.at(-1) + 4 <= tall && ys[0] >= 0);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 4, `${tall}: ${ys}`);
  }
});

test("a cell is stronger the more it had, and only empty with none", () => {
  assert.equal(strengthOf(0, 100, 4), 0);
  assert.equal(strengthOf(1, 100, 4), 1);
  assert.equal(strengthOf(100, 100, 4), 4);
  assert.equal(strengthOf(300, 100, 4), 4);
  assert.equal(strengthOf(1, 0, 4), 0);
});

test("the last column always has its name, and the others as many as fit", () => {
  assert.deepEqual(namedOf(4, 50, 40), [true, true, true, true]);
  assert.deepEqual(namedOf(5, 20, 40), [true, false, true, false, true]);
  assert.equal(namedOf(30, 17, 50).at(-1), true);
});

test("a press means the nearest dot, which says which value it is, and one out in the open means none", () => {
  const shares = [0.2, 0.5, 0.9, 0.5],
    dots = dotsIn(shares, { w: 60, tall: 120, dot: 4 });
  for (const one of dots) assert.equal(dotAt(dots, one.x + 3, one.y + 3, 4), one);
  assert.deepEqual(dots.map(({ nth }) => nth).sort(), [0, 1, 2, 3]);
  const top = dots.find(({ nth }) => nth === 2);
  assert.equal(dotAt(dots, top.x + 2, top.y + 12, 4), top, "a finger's width off still means it");
  assert.equal(dotAt(dots, 2, 118, 4), null);
  assert.equal(dotAt([], 2, 2, 4), null);
});
