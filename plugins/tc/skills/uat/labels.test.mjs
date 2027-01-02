import assert from "node:assert/strict";
import { test } from "node:test";

import { placeLabels } from "./labels.js";

const ROOM = { wide: 600, high: 400 };
const words = (x, y, wide = 90) => ({ x, y, wide, high: 24 });
const apart = ([l, t, w, h], [l2, t2, w2, h2]) => l + w <= l2 || l2 + w2 <= l || t + h <= t2 || t2 + h2 <= t;
// Everything that has to hold however crowded it is.
function holds(list, placed, blocks = []) {
  placed.forEach((one, i) => {
    if (!one) return;
    const [l, t, w, h] = one.box;
    assert.ok(l >= 0 && t >= 0 && l + w <= ROOM.wide && t + h <= ROOM.high, `label ${i} is inside`);
    placed.forEach((other, k) => assert.ok(k <= i || !other || apart(one.box, other.box), `${i} and ${k} are apart`));
    list.forEach(({ x, y }, k) => assert.ok(apart(one.box, [x, y, 0, 0]), `label ${i} is off point ${k}`));
    blocks.forEach((block) => assert.ok(apart(one.box, block), `label ${i} is off what's drawn there`));
  });
}

test("a label with room stands right beside its point, with no line", () => {
  const list = [words(300, 200)],
    [one] = placeLabels(list, ROOM);
  holds(list, [one]);
  assert.equal(one.line, null);
  assert.ok(one.box[0] - 300 < 16, "close on its right");
});

test("one at the picture's edge goes to the side with room", () => {
  const list = [words(596, 4), words(3, 397)],
    placed = placeLabels(list, ROOM);
  assert.ok(placed.every(Boolean));
  holds(list, placed);
});

test("crowded points move their labels apart, each with a line back to its own", () => {
  const list = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => words(290 + (i % 4) * 8, 190 + Math.floor(i / 4) * 10)),
    placed = placeLabels(list, ROOM);
  assert.ok(placed.every(Boolean), "all eight are there");
  holds(list, placed);
  assert.ok(placed.filter(({ line }) => line).length >= 4);
  placed.forEach(({ line }, i) => line && assert.deepEqual(line.slice(0, 2), [list[i].x, list[i].y]));
});

test("a label keeps off a ring and a number that's there, and prefers a calm spot", () => {
  const list = [words(300, 200)],
    ring = [308, 180, 120, 40];
  holds(list, placeLabels(list, ROOM, { blocks: [ring] }), [ring]);
  const [calm] = placeLabels(list, ROOM, { busy: ([l]) => (l > 250 ? 90 : 0) });
  assert.ok(calm.box[0] < 250);
});

test("one that fits nowhere is null, and the others stay", () => {
  const list = [words(300, 200), words(100, 100, 700)],
    placed = placeLabels(list, ROOM);
  assert.equal(placed[1], null);
  holds(list, placed);
  assert.ok(placed[0]);
});

test("at random: whatever is placed never overlaps, and up to ten nearly always all fit", () => {
  let seed = 11,
    missing = 0;
  const next = (most) => (seed = (seed * 48271) % 2147483647) % most;
  for (let round = 0; round < 150; round++) {
    const list = Array.from({ length: 1 + next(10) }, () => words(next(600), next(400), 40 + next(110))),
      placed = placeLabels(list, ROOM);
    holds(list, placed);
    missing += placed.filter((one) => !one).length;
  }
  assert.ok(missing <= 2, `${missing} had no room`);
});
