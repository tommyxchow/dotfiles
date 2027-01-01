import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { DAYS, begunIn, countsOf, dayIn, later, stripOf, under, weekOf, weekWords } =
  await loadMod("tc-docs/activity-week.js");
const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const NOW = at(24, 15);
const close = (by, when, began) => ({ closed: true, by, session: `s-${by}`, at: when, began });
const shipped = (by, when, title, more = {}) => ({
  id: `${by}-${when}`,
  kind: "shipped",
  by,
  at: when,
  title,
  areas: [],
  ...more,
});
const week = (more = {}) =>
  weekOf({ closes: [], entries: [], stories: [], running: [], end: at(24), now: NOW, ...more });

test("a week is seven days up to its last, the newest first, and each bar has its session's story of that day", () => {
  const story = { id: "one", day: "2026-12-23", by: "Glow", at: at(23, 10), decisions: [] },
    { days } = week({
      closes: [close("glow", at(23, 10), at(23, 9)), close("side", at(23, 12), at(23, 11))],
      entries: [shipped("glow", at(23, 10), "The glow is softer")],
      stories: [story],
    });
  assert.equal(days.length, DAYS);
  assert.deepEqual([days[0].day, days.at(-1).day], ["2026-12-24", "2026-12-18"]);
  assert.deepEqual(
    days[1].bars.map(({ by, story }) => [by, story?.id ?? null]),
    [
      ["glow", "one"],
      ["side", null],
    ],
  );
  assert.deepEqual(
    days[1].bars[0].marks.map(({ kind, says }) => [kind, says]),
    [["shipped", "The glow is softer"]],
  );
});

test("one that went on past midnight is in both days, and what no session did is under the bars", () => {
  const { days } = week({
    closes: [close("night", at(23, 1), at(22, 22))],
    entries: [shipped("hq", at(23, 14), "A new note")],
  });
  assert.deepEqual([days[1].bars[0].cutLeft, days[2].bars[0].cutRight], [true, true]);
  assert.deepEqual(
    days[1].loose.map(({ says }) => says),
    ["A new note"],
  );
});

test("a week that's over has nobody still at work in it", () => {
  const running = [{ by: "glow", born: at(24, 13) }];
  assert.equal(week({ running }).days[0].bars.length, 1);
  assert.deepEqual(
    week({ running, end: at(17) }).days.flatMap(({ bars }) => bars),
    [],
  );
});

const px = (words) => words.length * 6;
test("a day has room for its name with nothing on it, and what the pointer is on is a bar, its name or a loose dot", () => {
  const { days } = week({
    closes: [close("glow", at(23, 10), at(23, 9)), close("late", at(23, 23, 50), at(23, 23, 40))],
    entries: [shipped("hq", at(23, 14), "A new note")],
  });
  const wide = 960,
    day = dayIn(days[1], { wide, px });
  assert.ok(dayIn(days[3], { wide, px }).tall >= 50);
  const [glow, late] = day.bars,
    middle = glow.top + 5;
  assert.equal(under(day, glow.left + 2, middle).by, "glow");
  assert.equal(under(day, glow.right + 100, middle), null);
  assert.ok(late.named.left < late.left, "at the end of a day the name is in front");
  assert.equal(under(day, late.named.left + 2, late.top + 5).by, "late");
  assert.ok(late.right <= wide);
  assert.equal(under(day, day.dots[0].left + 4, day.dots[0].top).says, "A new note");
});

test("the hours stand under the clock's own on a day the clocks change", () => {
  const start = new Date(2026, 10, 1).getTime(), // 25 hours long in the United States.
    noon = new Date(2026, 10, 1, 12).getTime();
  const { x } = dayIn({ start, bars: [], loose: [] }, { wide: 240, px });
  assert.deepEqual([x(noon), x(later(start, 1))], [120, 240]);
});

test("a week says its days, with both months where it's in two", () => {
  assert.equal(weekWords(at(24)), "Dec 18\u201324");
  assert.equal(weekWords(at(3)), "Nov 27 \u2013 Dec 3");
});

test("the first half of a session over midnight has the story its second day has", () => {
  const story = { id: "one", day: "2026-12-23", by: "night", at: at(23, 1), entries: [], decisions: [] },
    { days } = week({ closes: [close("night", at(23, 2), at(22, 22))], stories: [story] });
  assert.deepEqual([days[1].bars[0].story?.id, days[2].bars[0].story?.id], ["one", "one"]);
});

test("a session with two stories in a day has the one its bar's work is in", () => {
  const entries = [shipped("glow", at(23, 9), "One"), shipped("glow", at(23, 20), "Two")],
    story = (id, entry) => ({ id, day: "2026-12-23", by: "glow", at: entry.at, entries: [entry], decisions: [] }),
    { days } = week({
      closes: [close("glow", at(23, 9), at(23, 8)), close("glow", at(23, 20), at(23, 19))],
      entries,
      stories: [story("two", entries[1]), story("one", entries[0])],
    });
  assert.deepEqual(
    days[1].bars.map(({ story }) => story.id),
    ["one", "two"],
  );
});

test("a session's word from before the week still says that its next work is new", () => {
  const { days } = week({ closes: [close("glow", at(10, 18), at(10, 9)), close("glow", at(18, 11), at(10, 9))] });
  assert.equal(days.at(-1).bars[0].since, at(18, 11));
});

test("bars stay on the page on the days the clocks change", () => {
  for (const [month, day] of [
    [2, 8],
    [10, 1],
  ]) {
    const on = (h, m = 0) => new Date(2026, month, day, h, m).getTime(),
      { days } = week({ closes: [close("glow", on(21, 30), on(9))], end: on(0) }),
      { bars } = dayIn(days[0], { wide: 960, px: () => 40 });
    assert.ok(bars[0].left >= 0 && bars[0].right <= 960, `${bars[0].left} to ${bars[0].right}`);
  }
});

test("two answers in one message are a dot each, or one that has both, and each opens its own session's story", () => {
  const entry = { id: "ans", kind: "decided", by: "hq", at: at(23, 14), title: "Two answers" },
    answer = (by, title) => ({ entries: [entry], at: entry.at, by, title, over: [] }),
    story = (by) => ({
      id: by,
      day: "2026-12-23",
      at: entry.at,
      by,
      entries: [],
      decisions: [answer(by, `What ${by} asked`)],
    }),
    { days } = week({ entries: [entry], stories: [story("beta"), story("alpha")] }),
    { loose } = days[1];
  assert.deepEqual(
    loose.map(({ by, story }) => [by, story.id]),
    [
      ["beta", "beta"],
      ["alpha", "alpha"],
    ],
  );
  assert.equal(new Set(loose.map(({ id }) => id)).size, 2);
  const { dots } = dayIn(days[1], { wide: 600, px });
  assert.equal(dots.length, 1, "or the pointer only ever finds the first");
  assert.deepEqual(
    dots[0].also.map(({ by }) => by),
    ["alpha"],
  );
  // One you sent back is under one you decided at the same spot, which has its color.
  const sent = [{ back: true }, {}].map((more, i) => ({ id: `${i}`, at: at(23, 14), kind: "decided", ...more }));
  assert.equal(dayIn({ ...days[1], bars: [], loose: sent }, { wide: 600, px }).dots[0].id, "1");
});

test("no name runs on past now: it goes before its bar, or is cut there", () => {
  const { days } = week({ closes: [close("a-long-name", at(24, 14, 50), at(24, 14, 40))] }),
    { bars, x } = dayIn(days[0], { wide: 1200, px, now: NOW }),
    [{ named, left }] = bars;
  assert.ok(named.left < left);
  assert.ok(named.left + named.room <= x(NOW));
});

test("a day's strip is stronger where more were at work, and an hour still ahead has no strength", () => {
  const many = Array.from({ length: 5 }, (_, i) => close(`job-${i}`, at(24, 11), at(24, 10))),
    { days } = week({ closes: [...many, close("glow", at(24, 13), at(24, 11, 30)), close("word", at(23, 9))] });
  assert.deepEqual(stripOf(days[0], NOW), [
    { from: 0, to: 10, level: 0 },
    { from: 10, to: 11, level: 3 },
    { from: 11, to: 13, level: 1 },
    { from: 13, to: 16, level: 0 },
    { from: 16, to: 24, level: null },
  ]);
  assert.equal(stripOf(days[1], NOW)[1].level, 1, "one the log has a single word of still shows");
  assert.deepEqual(days[0].ran.slice(9, 14), [0, 5, 1, 1, 0], "and an hour says how many ran in it");
  assert.equal(days[1].ran[9], 1);
  assert.deepEqual(
    [at(25), at(24), at(23)].map((start) => begunIn(start, NOW)),
    [0, 16, 24],
    "none of tomorrow's hours have begun, and all of yesterday's",
  );
});

test("a day counts what shipped, what went wrong and what was decided, and says nothing of what there was none of", () => {
  const { days } = week({ decisions: [{ at: at(23, 9) }, { at: at(23, 10) }, { at: at(10) }] });
  assert.deepEqual([days[0].decided, days[1].decided], [0, 2]);
  const back = week({
    decisions: [
      { at: at(23, 9), decisions: [{ back: true }] },
      { at: at(23, 10), decisions: [{}] },
    ],
  });
  assert.equal(back.days[1].decided, 1, "one you sent back isn't decided");
  assert.equal(countsOf({ shipped: 3, wrong: 1, decided: 2 }), "3 shipped, 1 went wrong, you decided 2");
  assert.equal(countsOf({ decided: 5, made: 3 }), "you decided 5, 3 decided for you");
  assert.equal(countsOf({ shipped: 3, docs: 2 }), "3 shipped, 2 new docs");
  assert.equal(countsOf({ docs: 1 }), "1 new doc");
  assert.deepEqual([countsOf({ decided: 0, wrong: 1 }), countsOf({ decided: 0, wrong: 0 })], ["1 went wrong", ""]);
});
