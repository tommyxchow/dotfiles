import { test } from "node:test";
import assert from "node:assert/strict";
import { Aim } from "./aim.js";

// A card beside a list of rows, 12px past them, level with a row that starts 100 down.
const BESIDE = { x: 420, y: 100, width: 339, height: 300 };
// A pointer that goes `steps` of [x, y] px, 8ms apart, from a rest at `from`.
function going(from, steps, box, every = 8) {
  const aim = new Aim();
  let now = 1000, [x, y] = from;
  aim.to({ x, y }, now); now += 500;
  for (const [dx, dy] of steps) { x += dx; y += dy; now += every; aim.to({ x, y }, now); }
  return { aim, now, heads: aim.heads(box, now) };
}
const times = (n, step) => Array.from({ length: n }, () => step);

test("a slant toward the card counts, up to twice as far down as across, and straight down doesn't", () => {
  const heads = (step) => going([200, 114], times(8, step), BESIDE).heads;
  assert.deepEqual([[6, 0], [6, 5], [4, 7], [2, 5], [0, 6], [1, 6]].map(heads), [true, true, true, false, false, false]);
  assert.equal(heads([-6, 1]), false, "away from it");
});

test("a card on any side of the pointer works the same", () => {
  const above = { x: 100, y: 60, width: 339, height: 200 }, below = { x: 100, y: 300, width: 339, height: 200 }, left = { x: 0, y: 100, width: 90, height: 300 };
  // From the far end of a wide row, up to the card over its near end, or straight up to the row over it.
  assert.deepEqual([going([800, 280], times(8, [-9, -2]), above).heads, going([800, 280], times(8, [0, -6]), above).heads], [true, false]);
  // Under a tab: down to it in a slant, or along to the next tab.
  assert.deepEqual([going([150, 280], times(4, [4, 3]), below).heads, going([150, 280], times(8, [6, 0]), below).heads], [true, false]);
  assert.equal(going([200, 114], times(8, [-6, 4]), left).heads, true);
});

test("a hand that starts off over the card's corner still counts, and one well past it doesn't", () => {
  assert.equal(going([200, 114], times(8, [6, -1]), BESIDE).heads, true);
  assert.equal(going([200, 114], times(8, [6, -5]), BESIDE).heads, false);
});

test("turning back shows within a few px", () => {
  const there = times(10, [6, 4]), back = (n) => going([150, 114], [...there, ...times(n, [-4, 1])], BESIDE).heads;
  assert.equal(back(0), true); assert.equal(back(3), false);
});

test("a stop starts it over, and a tremble after one changes nothing", () => {
  const { aim, now } = going([200, 114], times(8, [5, 4]), BESIDE);
  assert.equal(aim.heads(BESIDE, now + 90), true, "still on its way for a moment");
  assert.equal(aim.heads(BESIDE, now + 101), false, "resting, like over a list that scrolls under it");
  const at = { x: 240, y: 146 };
  aim.to({ x: at.x, y: at.y + 1 }, now + 300);
  assert.equal(aim.heads(BESIDE, now + 300), true, "1px says nothing yet, so what it was stands");
  for (let i = 2; i < 8; i++) aim.to({ x: at.x, y: at.y + i }, now + 300 + 8 * i);
  assert.equal(aim.heads(BESIDE, now + 360), false, "and going down after it is read on its own");
});

test("with no card, no move, or the same place again it says no", () => {
  const aim = new Aim();
  assert.equal(aim.heads(BESIDE, 0), false);
  assert.equal(aim.to({ x: 5, y: 5 }, 0), true); assert.equal(aim.to({ x: 5, y: 5 }, 8), false);
  assert.equal(aim.heads(BESIDE, 8), false); assert.equal(aim.heads(null, 8), false);
});

test("it keeps a short piece of the path, however far the pointer goes", () => {
  assert.ok(going([0, 114], times(400, [1, 0]), BESIDE).aim.path.length <= 20);
});
