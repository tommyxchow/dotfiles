import { test } from "node:test";
import assert from "node:assert/strict";
import { columns, holdsMost, remember, seated, speedOf } from "./usage-past.js";

const STEP = 2500;

const said = (bytes, held) => {
  const { n, unit } = speedOf(bytes, held);
  return `${n} ${unit}`;
};

test("a speed has two digits, and is never a thousand of its unit", () => {
  assert.deepEqual(
    [0, 400, 13_991, 313_737, 994_000, 996_000, 1_240_000, 9_940_000, 9_960_000, 118_000_000, 1_250_000_000].map((n) =>
      said(n),
    ),
    [
      "0 KB/s",
      "0 KB/s",
      "14 KB/s",
      "310 KB/s",
      "990 KB/s",
      "1.0 MB/s",
      "1.2 MB/s",
      "9.9 MB/s",
      "10 MB/s",
      "120 MB/s",
      "1.3 GB/s",
    ],
  );
});

test("a speed keeps its unit until it can't be said in it, and is in the larger one at once", () => {
  assert.equal(said(700_000, "MB/s"), "0.7 MB/s");
  assert.equal(said(100_000, "MB/s"), "0.1 MB/s");
  assert.equal(said(94_000, "MB/s"), "94 KB/s");
  assert.equal(said(1_100_000, "KB/s"), "1.1 MB/s");
  // Said again with the unit it came to, it's the same, since each draw asks.
  for (const bytes of [94_000, 700_000, 1_100_000])
    assert.deepEqual(speedOf(bytes, speedOf(bytes, "MB/s").unit), speedOf(bytes, "MB/s"));
});

const names = (seats) => seats.map((one) => one && `${one.name} ${one.cpu}`);
const of = (all) => Object.entries(all).map(([name, cpu]) => ({ name, cpu }));

test("programs come in by how busy they are, and one keeps its place while it's among the busiest", () => {
  const first = seated([], of({ blender: 11, defender: 9, herdr: 8, node: 7, chrome: 2 }), 4);
  assert.deepEqual(names(first), ["blender 11", "defender 9", "herdr 8", "node 7"]);
  const next = seated(first, of({ defender: 16, herdr: 11, blender: 8, chrome: 7, node: 6 }), 4);
  assert.deepEqual(names(next), ["blender 8", "defender 16", "herdr 11", "node 6"], "chrome is hardly ahead of node");
  assert.deepEqual(names(seated([], of({ node: 3 }), 4)), ["node 3", null, null, null]);
  assert.deepEqual(names(seated(first, [], 4)), ["blender 0", "defender 0", "herdr 0", "node 0"]);
});

test("one that's far busier takes the place of the least busy, and one that rests gives its up to any", () => {
  const first = seated([], of({ blender: 11, defender: 9, herdr: 8, node: 7 }), 4);
  assert.deepEqual(names(seated(first, of({ ffmpeg: 40, blender: 11, defender: 9, herdr: 8, node: 7 }), 4)), [
    "blender 11",
    "defender 9",
    "herdr 8",
    "ffmpeg 40",
  ]);
  assert.deepEqual(names(seated(first, of({ blender: 11, defender: 9, node: 7, chrome: 1 }), 4)), [
    "blender 11",
    "defender 9",
    "chrome 1",
    "node 7",
  ]);
});

test("a graph has a column for each moment something was read, and the most of what fell in one", () => {
  const T = 1000 * STEP;
  let past = [];
  for (const [from, at, cpu] of [
    [0, 1, 10],
    [1, 1.4, 90],
    [1.4, 1.9, 20],
    [1.9, 4.9, 30], // One that took long stands for all of its time.
  ])
    past = remember(past, { from: T + from * STEP, at: T + at * STEP, cpu }, T + 5 * STEP);
  assert.deepEqual(columns(past, "cpu", 7, T + 4.9 * STEP, STEP), [null, null, 10, 90, 30, 30, 30]);
  assert.deepEqual(columns(past, "down", 3, T + 4.9 * STEP, STEP), [null, null, null]);
});

test("a column that's drawn stays as it is while the next ones come", () => {
  const T = 1000 * STEP,
    every = 0.83; // A reading's time and a column's never fall together.
  let past = [],
    last = null;
  for (let i = 1; i < 60; i++) {
    const at = T + i * every * STEP;
    past = remember(past, { from: at - every * STEP, at, cpu: (i * 37) % 100 }, at);
    const now = columns(past, "cpu", 26, at, STEP),
      until = Math.ceil(at / STEP);
    if (last) {
      const by = until - last.until,
        whole = last.now.slice(by, -1); // The newest can still be under way.
      assert.deepEqual(now.slice(0, whole.length), whole, `after ${i}`);
    }
    last = { now, until };
  }
});

test("the rings' own reading fills in only where the card had none", () => {
  const T = 1000 * STEP;
  let past = remember([], { from: T, at: T + 4 * STEP, cpu: 50, rough: true }, T + 4 * STEP);
  past = remember(past, { from: T + 2 * STEP, at: T + 3 * STEP, cpu: 80 }, T + 4 * STEP);
  assert.deepEqual(columns(past, "cpu", 5, T + 4 * STEP, STEP), [null, 50, 50, 80, 50]);
  assert.deepEqual(
    columns(past, "cpu", 8, T + 10 * STEP, STEP),
    [80, 50, 50, 50, 50, 50, null, null],
    "until the next would be in",
  );
  assert.equal(remember(past, { from: T, at: T + 60 * STEP, cpu: 1 }, T + 60 * STEP).length, 1, "and what's old goes");
});

test("what holds the most memory stays said while it's nearly the first", () => {
  const of = (...all) => all.map(([name, bytes]) => ({ name, bytes }));
  const first = holdsMost(null, of(["chrome", 100], ["game", 90]));
  assert.equal(first.name, "chrome");
  assert.deepEqual(holdsMost(first, of(["game", 110], ["chrome", 100])), { name: "chrome", bytes: 100 });
  assert.equal(holdsMost(first, of(["game", 200], ["chrome", 100])).name, "game");
  assert.equal(holdsMost(first, []), null);
});
