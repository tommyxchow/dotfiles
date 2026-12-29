// What Today on Home is drawn from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";
const { bricksIn, dayIn, barOf, hourAt, hoursIn, numbersOf, mostOf, stackIn } = await loadMod("tc-docs/home-day.js");

const MINUTE = 60_000,
  at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
let made = 0;
const live = (when, took = null) => ({
  id: `l${++made}`,
  at: when,
  kind: "shipped",
  title: `Change ${made}`,
  links: [],
  ...(took && { took: { asked: { at: when - took * MINUTE }, live: { at: when } } }),
});
const decided = (when, back = false) => ({ id: `d${++made}`, at: when, title: "Which?", back });
const read = (when, doc) => ({ id: `r${++made}`, at: when, kind: "read", title: "A doc", links: [doc] });
const ids = (log, now) =>
  Object.fromEntries(numbersOf(dayIn(log, now), now).map(({ id, n, usual }) => [id, [n, usual]]));

test("each thing stands in the hour it was, and only what's of today", () => {
  const log = {
      entries: [live(at(26, 9, 59)), live(at(26, 9)), live(at(26, 0)), live(at(25, 23, 59))],
      decisions: [decided(at(26, 2)), decided(at(26, 2), true)],
    },
    day = dayIn(log, at(26, 11));
  const counts = (kind) => day[kind].map(({ had }) => had.length);
  assert.deepEqual([counts("live")[0], counts("live")[9], counts("live").reduce((a, b) => a + b)], [1, 2, 3]);
  assert.deepEqual(
    [counts("decided")[2], counts("decided").reduce((a, b) => a + b)],
    [1, 1],
    "one sent back isn't decided",
  );
});

test("usual is the middle of the days before, up to this time of day, and needs three of them", () => {
  const now = at(26, 10),
    // 2, 4 and 9 by ten in the morning, and more after it, which a morning isn't set against.
    entries = [2, 4, 9].flatMap((n, i) => [
      ...Array.from({ length: n }, () => live(at(25 - i, 8), 60 + i)),
      ...Array.from({ length: 20 }, () => live(at(25 - i, 20), 60 + i)),
    ]),
    log = { entries: [live(at(26, 8), 30), ...entries], decisions: [] };
  assert.deepEqual(ids(log, now), { live: [1, 4], took: [30, 61] });
  const two = { entries: log.entries.filter(({ at: when }) => when >= at(24, 0)), decisions: [] };
  assert.deepEqual(ids(two, now), { live: [1, null], took: [30, null] });
  assert.ok(
    dayIn(two, now).live.every(({ usual }) => !usual),
    "and no usual day is drawn for the hours to come",
  );
  assert.equal(dayIn(log, now).live[20].usual, 20);
});

test("an hour still to come is one bar, as tall as its bricks would be together", () => {
  const at = { x: 10, w: 12, line: 54 };
  for (const up of [true, false])
    for (const n of [1, 5, 40]) {
      const all = stackIn(n, { ...at, up, ...bricksIn(n, 54) }),
        [bar, ...more] = barOf(all);
      assert.equal(more.length, 0);
      assert.deepEqual([bar.x, bar.w], [10, 12]);
      assert.equal(bar.y, Math.min(...all.map(({ y }) => y)));
      assert.equal(bar.y + bar.h, Math.max(...all.map(({ y, h }) => y + h)));
    }
  assert.deepEqual(barOf([]), []);
});

test("a day with nothing in the log at all isn't one of the usual ones", () => {
  const entries = [25, 24, 22, 20].map((day) => live(at(day, 1))),
    { before } = dayIn({ entries, decisions: [] }, at(26, 10));
  assert.equal(before.length, 4);
});

test("a number that is nothing isn't there, a doc counts once, and right after midnight there's none", () => {
  const entries = [read(at(26, 3), "/a.md"), read(at(26, 2), "/a.md"), read(at(26, 2), "/b.md")];
  assert.deepEqual(Object.keys(ids({ entries, decisions: [] }, at(26, 4))), ["read"]);
  assert.equal(ids({ entries, decisions: [] }, at(26, 4)).read[0], 2);
  assert.deepEqual(ids({ entries, decisions: [] }, at(27, 0, 1)), {});
});

test("it's counted once for each reading of the log and day", () => {
  const log = { entries: [live(at(26, 3))], decisions: [] },
    was = dayIn(log, at(26, 4));
  assert.equal(dayIn(log, at(26, 23)), was);
  assert.notEqual(dayIn({ ...log, entries: [...log.entries] }, at(26, 23)), was);
  assert.notEqual(dayIn(log, at(27, 1)), was);
});

test("the hours end where the room does, on whole pixels, in every width of the side column", () => {
  for (let room = 280; room <= 360; room++) {
    const { x, w, wide } = hoursIn(room);
    assert.equal(wide, room);
    assert.equal(x[23] + w, room, String(room));
    assert.ok(w >= 8 && x.every(Number.isInteger));
    assert.ok(
      x.every((from, i) => !i || from >= x[i - 1] + w + 3),
      "none lies over the next, and the line at now has its room",
    );
  }
});

test("a brick is one thing, from the line on, and an hour with more in it is never drawn lower than one with less", () => {
  const at = { x: 100, w: 12, line: 54 },
    tall = (n, most, up) => {
      const boxes = stackIn(n, { ...at, up, ...bricksIn(most, 54) }),
        ends = boxes.flatMap(({ y, h }) => [y, y + h]);
      return { many: boxes.length, from: Math.min(...ends), to: Math.max(...ends) };
    };
  assert.deepEqual(stackIn(2, { ...at, up: true, ...bricksIn(6, 54) }), [
    { x: 100, y: 46, w: 12, h: 7 },
    { x: 100, y: 38, w: 12, h: 7 },
  ]);
  assert.equal(stackIn(1, { ...at, up: false, ...bricksIn(6, 54) })[0].y, 56, "as far from the line under it");
  for (const most of [1, 6, 7, 9, 13, 18, 19, 40, 125]) {
    const { many, from } = tall(most, most, true),
      { to } = tall(most, most, false);
    assert.ok(from >= 0 && to <= 110, `${most} fit`);
    assert.equal(many, most <= 18 ? most : 1);
    assert.ok(tall(1, most, true).from < 54, "one thing is always seen");
    for (let n = 2; n <= most; n++) assert.ok(tall(n, most, true).from <= tall(n - 1, most, true).from);
  }
  assert.deepEqual(stackIn(0, { ...at, up: true, ...bricksIn(125, 54) }), []);
});

test("bricks keep their size as a day fills up to what's usual", () => {
  const usual = [25, 24, 23].flatMap((day) => Array.from({ length: 8 }, (_, i) => live(at(day, 20, i)))),
    most = (its) => mostOf(dayIn({ entries: [...its, ...usual], decisions: [] }, at(26, 21)));
  assert.equal(most([]), 8);
  assert.equal(most([live(at(26, 9))]), 8);
  assert.equal(most(Array.from({ length: 11 }, (_, i) => live(at(26, 9, i)))), 11);
  assert.equal(mostOf(dayIn({ entries: [], decisions: [] }, at(26, 9))), 1);
});

test("the pointer is on the nearest hour", () => {
  const its = hoursIn(321);
  for (const [i, x] of its.x.entries()) assert.deepEqual([hourAt(its, x), hourAt(its, x + its.w - 1)], [i, i]);
  assert.deepEqual([hourAt(its, -5), hourAt(its, 9999)], [0, 23]);
});

test("a day one project had nothing in still counts, as long as anything was in the log", () => {
  const its = [25, 22, 20].flatMap((day) => [1, 2, 3, 4].map((hour) => live(at(day, hour)))),
    all = [...its, live(at(24, 1)), live(at(23, 1)), live(at(21, 1))].sort((a, b) => b.at - a.at),
    log = { entries: [live(at(26, 1)), ...its], all: [live(at(26, 1)), ...all], decisions: [] };
  assert.deepEqual(ids(log, at(26, 10)).live, [1, 2]);
});

test("this time of day is the clock's, on the days it changes too", () => {
  const was = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    for (const [month, day] of [
      [10, 1],
      [2, 8],
    ]) {
      const when = (ago, hour, minute) => new Date(2026, month, day - ago, hour, minute).getTime(),
        entries = [1, 2, 3, 4].flatMap((ago) => [10, 9, 8].map((hour) => live(when(ago, hour, 30))));
      assert.deepEqual(
        ids({ entries: [live(when(0, 9, 0)), ...entries], decisions: [] }, when(0, 10, 0)).live,
        [1, 2],
        `month ${month + 1}`,
      );
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});
