// Your requests by when you asked: which days it has, where it starts, and how it goes back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { host, loadMod } from "../../test/fake-host.mjs";

host.state = { ...host.state };
const { WayBack, midnight, timelineOf } = await loadMod("tc-docs/asked-timeline.js");
const NOW = new Date(2026, 11, 26, 0, 31).getTime(),
  day = (d, hour = 12, minute = 0, month = 11) => new Date(2026, month, d, hour, minute).getTime(),
  asks = (...times) => times.map((asked, i) => ({ number: i + 1, asked })),
  numbers = ({ days }) => days.map(({ asks }) => asks.map(({ number }) => number));

test("it's newest first, by day, with every day's own count over it", () => {
  const its = timelineOf(asks(day(25, 9), day(26, 0, 13), day(25, 23), day(22)), new WayBack(), 1, NOW);
  assert.deepEqual(numbers(its), [[2], [3, 1], [4]]);
  assert.deepEqual(
    its.week.map(({ many }) => many),
    [0, 0, 1, 0, 0, 2, 1],
  );
  assert.deepEqual([its.week.at(-1).isPicked, its.left, its.on], [true, 0, null]);
});

test("a press on a day starts the list there, and what's older follows it", () => {
  const way = new WayBack(),
    all = asks(day(26, 0, 13), day(25), day(24), day(12));
  way.go(midnight(day(25)), 1);
  assert.deepEqual(numbers(timelineOf(all, way, 1, NOW)), [[2], [3], [4]]);
  assert.deepEqual(
    numbers(timelineOf(all, way, 2, NOW)),
    [[1], [2], [3], [4]],
    "once you've been away it's today again",
  );
});

test("a press on the arrow goes a week back, past one with nothing in it, and on again to today", () => {
  const way = new WayBack(),
    all = asks(day(26, 0, 13), day(2), day(1));
  let its = timelineOf(all, way, 1, NOW);
  assert.equal(its.back, midnight(day(2)));
  way.go(its.back, 1);
  its = timelineOf(all, way, 1, NOW);
  assert.deepEqual(numbers(its), [[2], [3]]);
  assert.equal(its.week.find(({ isPicked }) => isPicked).at, midnight(day(2)));
  assert.equal(its.back, null, "and nothing older");
  assert.equal(its.on, midnight(NOW));
});

test("500 of them, 92 in one day, start with the newest few and come 50 at a time", () => {
  const way = new WayBack(),
    all = asks(...Array.from({ length: 500 }, (_, i) => day(25, 23, 59) - i * 900_000 * (i < 92 ? 1 : 1.2)));
  let its = timelineOf(all, way, 1, NOW);
  assert.deepEqual([numbers(its).flat().length, its.next, its.left], [25, 50, 475]);
  way.more += its.next;
  its = timelineOf(all, way, 1, NOW);
  assert.equal(numbers(its).flat().length, 75);
  assert.ok(its.days[0].many >= 92, "the day says all it has");
  assert.deepEqual(
    numbers(its).flat(),
    numbers(its)
      .flat()
      .toSorted((a, b) => a - b),
    "none is missed or twice",
  );
});

test("one more than it shows isn't held back, and a day the clocks change is one day", () => {
  const many = Array.from({ length: 26 }, (_, i) => day(25, 23, 59) - i * 60_000);
  assert.equal(timelineOf(asks(...many), new WayBack(), 1, NOW).left, 0);
  const november = new Date(2026, 10, 3, 12).getTime(),
    { week } = timelineOf(asks(day(1, 12, 0, 10), day(31, 23, 0, 9)), new WayBack(), 1, november);
  assert.deepEqual(
    week.map(({ at }) => new Date(at).getHours()),
    Array(7).fill(0),
  );
  assert.deepEqual(
    week.map(({ many }) => many),
    [0, 0, 0, 1, 1, 0, 0],
  );
});
