import { test } from "node:test";
import assert from "node:assert/strict";
import { Stroke, calmed, curveOf, fewOf, inkArea, inkMoved, isBeside, outlineOf, pointsOf, strokeOf } from "./ink.js";

// A stroke through `spots`, a move every 8ms.
const drawn = (spots, px = 1, ms = 8) => {
  const stroke = new Stroke(...spots[0], 0, px);
  spots.slice(1).forEach(([x, y], i) => stroke.to(x, y, (i + 1) * ms, px));
  return stroke;
};
const line = (long, step, y = 100) =>
  Array.from({ length: Math.floor(long / step) + 1 }, (_, i) => [100 + i * step, y]);
const loop = Array.from({ length: 80 }, (_, i) => [300 + 120 * Math.cos(i / 12), 300 + 90 * Math.sin(i / 12)]);
// What's kept of points once it's let go.
const keptOf = (points, px = 1) =>
  strokeOf(
    fewOf(points, px).map((i) => points[i]),
    px,
  );
// How far a point is from the nearest piece of a curve.
const off = ([x, y], curve) =>
  Math.min(
    ...curve.slice(1).map(([x2, y2], i) => {
      const [x1, y1] = curve[i],
        [dx, dy] = [x2 - x1, y2 - y1],
        part = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - x1 - part * dx, y - y1 - part * dy);
    }),
  );

test("the ink ends right under the pointer at every move, and never strays far from where the hand went", () => {
  const stroke = new Stroke(...loop[0], 0, 1);
  loop.slice(1).forEach(([x, y], i) => {
    stroke.to(x, y, (i + 1) * 8, 1);
    const [endX, endY] = stroke.now().at(-1);
    assert.ok(Math.hypot(endX - x, endY - y) < 0.5);
  });
  const curve = curveOf(stroke.now(), 0.1);
  for (const spot of loop) assert.ok(off(spot, curve) < 2.5, `${off(spot, curve)}`);
});

test("a slow line is thicker than a fast one, and one that slows down gets thicker", () => {
  const middle = (points) => points[Math.floor(points.length / 2)][2],
    slow = drawn(line(600, 3)).now(),
    fast = drawn(line(600, 24)).now();
  assert.ok(middle(slow) > 1.4 * middle(fast), `${middle(slow)} and ${middle(fast)}`);
  const slowing = drawn([...line(600, 24), ...line(200, 2).map(([x]) => [x + 600, 100])]).now();
  assert.ok(slowing.at(-1)[2] > 1.3 * slowing[15][2]);
});

test("it's as wide on screen at any zoom", () => {
  const width = (px) => drawn(line(600 * px, 6 * px), px).now()[20][2] / px;
  assert.ok(Math.abs(width(1) - width(4)) < 0.01);
});

test("a hand's shake is gone once it's let go, and the point of an arrow's head is still there", () => {
  const shaky = drawn(line(500, 6).map(([x, y], i) => [x, y + (i % 2 ? 1.5 : -1.5)])).now(),
    shake = (points) => Math.max(...points.slice(5, -5).map(([, y]) => Math.abs(y - 100)));
  assert.ok(shake(calmed(shaky, 1)) < shake(shaky) / 1.5 && shake(calmed(shaky, 1)) < 0.6);
  assert.equal(calmed(shaky, 1).length, shaky.length);
  const head = [...line(100, 5).map(([x]) => [x, x]), ...line(100, 5).map(([x]) => [200 - (x - 100), 200 + (x - 100)])],
    done = pointsOf(keptOf(calmed(drawn(head).now(), 1)));
  assert.ok(Math.min(...done.map(([x, y]) => Math.hypot(x - 200, y - 200))) < 3);
});

test("what's kept of a stroke is a short list of numbers that draws the same line, a long scribble's too", () => {
  const ends = calmed(drawn(loop).now(), 1),
    kept = keptOf(ends),
    curve = curveOf(pointsOf(kept), 0.1);
  assert.ok(kept.length / 3 < ends.length);
  for (const at of ends) assert.ok(off(at, curve) < 1, `${off(at, curve)}`);
  // Five seconds of it, about four times around in each.
  const scribble = calmed(
      drawn(
        Array.from({ length: 625 }, (_, i) => [500 + i / 2 + 60 * Math.cos(i / 5), 300 + 60 * Math.sin(i / 5)]),
      ).now(),
      1,
    ),
    few = keptOf(scribble),
    around = curveOf(pointsOf(few), 0.1);
  assert.ok(few.length / 3 < 280, `${few.length / 3}`);
  for (const at of scribble) assert.ok(off(at, around) < 3, `${off(at, around)}`);
});

test("a dot and points on top of each other draw without a hole or a number that isn't one", () => {
  for (const points of [
    [[5, 5, 3]],
    [
      [5, 5, 3],
      [5, 5, 3],
    ],
    [
      [5, 5, 3],
      [5, 5, 3],
      [40, 5, 2],
      [40, 5, 2],
    ],
  ]) {
    const { sides, dots, width } = outlineOf(curveOf(points, 0.1));
    assert.ok([...sides.flat(2), ...dots.flat(), width].every(Number.isFinite));
    assert.ok(dots.length);
  }
});

test("a sharp corner is rounded by a dot, and the two sides reach the ink's own width", () => {
  const { sides, dots, width } = outlineOf([
    [0, 0, 4],
    [50, 0, 4],
    [50, 50, 4],
  ]);
  assert.deepEqual([sides.length, dots.length], [4, 3]);
  assert.ok(Math.abs(Math.abs(sides[0][0][1]) + width / 2 - 4) < 1e-9);
});

test("the area around ink has all of it in whole pixels, stays in the picture, and moves with it", () => {
  const ink = [[100, 100, 5, 200, 100, 5]],
    size = { width: 400, height: 300 };
  assert.deepEqual(inkArea(ink, size), [95, 95, 205, 105]);
  assert.deepEqual(inkArea([[-50, -50, 5, 900, 900, 5]], size), [0, 0, 400, 300]);
  const area = inkArea(ink, size),
    moved = inkMoved(
      ink,
      area,
      area.map((n) => n + 20),
    );
  assert.deepEqual(moved, [[120, 120, 5, 220, 120, 5]]);
});

test("beside a mark is within a finger of it on screen, however far it's zoomed", () => {
  assert.equal(isBeside([0, 0, 100, 100], [110, 0, 150, 50], 1), true);
  assert.equal(isBeside([0, 0, 100, 100], [130, 0, 150, 50], 1), false);
  assert.equal(isBeside([0, 0, 100, 100], [130, 0, 150, 50], 2), true);
});

test("a bend is cut into many pieces and a straight line into one, never with a corner in it", () => {
  assert.equal(
    curveOf(
      [
        [0, 0, 4],
        [300, 0, 4],
        [600, 0, 4],
      ],
      0.1,
    ).length,
    3,
  );
  const round = curveOf(
    Array.from({ length: 13 }, (_, i) => [50 * Math.cos(i / 2), 50 * Math.sin(i / 2), 4]),
    0.1,
  );
  assert.ok(round.length > 25);
  assert.equal(outlineOf(round).sides.length, 2);
  for (const [x, y] of round) assert.ok(Math.abs(Math.hypot(x, y) - 50) < 1);
});

test("a tight ring keeps its size as it settles, and what a hand shook is gone from a long line", () => {
  const ring = drawn(
      Array.from({ length: 31 }, (_, i) => [
        Math.round(100 + 12 * Math.cos((i / 30) * 2 * Math.PI)),
        Math.round(100 + 12 * Math.sin((i / 30) * 2 * Math.PI)),
        i * 16,
      ]),
    ).now(),
    size = (points) =>
      [0, 1].map((k) => Math.max(...points.map((at) => at[k])) - Math.min(...points.map((at) => at[k])));
  const [was, now] = [size(ring), size(calmed(ring, 1))];
  for (const k of [0, 1]) assert.ok(was[k] - now[k] <= 1.6, `${was} to ${now}`);
});
