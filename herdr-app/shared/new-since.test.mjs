import assert from "node:assert/strict";
import { test } from "node:test";
import { AWAY_MS, STAYS_MS, STILL_MS, divided, isThere, lineDay, looked, newestOf } from "./new-since.js";

const T = new Date(2026, 11, 24, 10, 2).getTime(),
  MIN = 60_000;

test("the line stands where you last were, and only when something came since", () => {
  const was = { seen: T, visit: T - MIN, line: null };
  assert.equal(looked(was, T + 40 * MIN, T + 5 * MIN).line, T);
  assert.equal(looked(was, T + 40 * MIN, T - 5 * MIN).line, null);
  assert.equal(looked(null, T, T - MIN).line, null, "a first look has nothing to compare with");
});

test("a short break isn't leaving, so a line keeps its place and none turns up", () => {
  const was = { seen: T, visit: T - MIN, line: null };
  assert.equal(looked(was, T + AWAY_MS - 1, T + MIN).line, null);
  assert.equal(looked({ ...was, line: T - 60 * MIN }, T + MIN, T).line, T - 60 * MIN);
});

test("it goes once you've had time to read it, never under the pointer", () => {
  const was = { seen: T + STAYS_MS - 1000, visit: T, line: T - 60 * MIN };
  assert.equal(looked(was, T + STAYS_MS, T).line, null);
  assert.equal(looked(was, T + STAYS_MS, T, true).line, was.line);
});

test("a clock set back, or weeks away, starts over", () => {
  assert.equal(looked({ seen: T, visit: T, line: null }, T - MIN, T).line, null);
  assert.equal(looked({ seen: T, visit: T, line: null }, T + 9 * 24 * 60 * MIN, T + MIN).line, null);
});

test("your own choices are no news", () => {
  const entries = [
    { kind: "decided", at: T + 3 },
    { kind: "shipped", at: T + 1 },
  ];
  assert.equal(newestOf(entries), T + 1);
  const { fresh, seen } = divided([entries[0]], T, undefined, ({ kind }) => kind !== "decided");
  assert.deepEqual([fresh.length, seen.length], [0, 1]);
});

test("rows go above the line or under it, and none is lost", () => {
  const rows = [{ at: T + 2 }, { at: T }, { at: T - 1 }];
  assert.deepEqual(divided(rows, T), { fresh: [rows[0]], seen: [rows[1], rows[2]] });
  assert.deepEqual(divided(rows, null), { fresh: [], seen: rows });
});

test("the line goes in the day it falls on, or under the last day that's all new", () => {
  assert.equal(lineDay(["2026-12-25", "2026-12-24"], T), "2026-12-24");
  assert.equal(lineDay(["2026-12-26", "2026-12-25"], T), "2026-12-25");
  assert.equal(lineDay(["2026-12-20"], T), undefined);
});

test("nobody is there once the pointer has been still, or with the window behind another", () => {
  const spot = { x: 1, y: 2 };
  assert.equal(isThere({ active: false, spot }, T), false);
  assert.equal(isThere({ active: true, spot }, T), true, "coming to the front counts");
  assert.equal(isThere({ active: true, spot }, T + STILL_MS), false);
  assert.equal(isThere({ active: true, spot: { x: 5, y: 2 } }, T + STILL_MS), true);
});
