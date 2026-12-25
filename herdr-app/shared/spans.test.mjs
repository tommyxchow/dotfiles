import assert from "node:assert/strict";
import { test } from "node:test";
import { hourOf, hoursOf, inDay, linesOf, spansOf } from "./spans.js";

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const close = (by, when, more = {}) => ({ closed: true, by, session: `s-${by}`, at: when, ...more });

test("a session is one span, from its first message to its last word", () => {
  const { spans } = spansOf({
    closes: [close("glow", at(24, 14), { began: at(24, 13) }), close("glow", at(24, 15))],
    now: at(24, 20),
  });
  assert.equal(spans.length, 1);
  assert.deepEqual([spans[0].from, spans[0].to, spans[0].known, spans[0].live], [at(24, 13), at(24, 15), true, false]);
});

test("one that goes quiet for hours and then goes on has two", () => {
  const { spans } = spansOf({
    closes: [close("glow", at(24, 9)), close("glow", at(24, 11, 59)), close("glow", at(24, 18), { began: at(24, 17) })],
    now: at(24, 20),
  });
  assert.deepEqual(
    spans.map(({ from, to }) => [from, to]),
    [
      [at(24, 9), at(24, 11, 59)],
      [at(24, 17), at(24, 18)],
    ],
  );
  assert.equal(spans[0].known, false);
  assert.equal(new Set(spans.map(({ id }) => id)).size, 2);
});

test("a start the log has from before the last span is not this one's", () => {
  const { spans } = spansOf({
    closes: [close("glow", at(24, 9), { began: at(24, 8) }), close("glow", at(24, 18), { began: at(24, 8) })],
    now: at(24, 20),
  });
  assert.deepEqual(
    spans.map(({ from, known }) => [from, known]),
    [
      [at(24, 8), true],
      [at(24, 18), false],
    ],
  );
});

test("HQ and messages of nobody have none", () => {
  assert.deepEqual(spansOf({ closes: [close("hq", at(24, 9)), close("", at(24, 9))], now: at(24, 20) }).spans, []);
});

test("one still at work goes up to now, and one that has said nothing yet starts when it was opened", () => {
  const { spans } = spansOf({
    closes: [close("glow", at(24, 9))],
    running: [
      { by: "glow", born: at(24, 8) },
      { by: "tab-size", born: at(24, 10) },
    ],
    now: at(24, 11),
  });
  assert.deepEqual(
    spans.map(({ by, from, to, live }) => [by, from, to, live]),
    [
      ["glow", at(24, 9), at(24, 11), true],
      ["tab-size", at(24, 10), at(24, 11), true],
    ],
  );
});

test("what went live goes in its session's span, a little after its last word too, and the rest is loose", () => {
  const live = { at: at(24, 9, 40), kind: "shipped", by: "Glow" },
    later = { at: at(24, 13), kind: "shipped", by: "glow" },
    own = { at: at(24, 9), kind: "decided", by: "hq" };
  const { spans, loose } = spansOf({
    closes: [close("glow", at(24, 9, 20), { began: at(24, 9) })],
    marks: [live, later, own],
    now: at(24, 20),
  });
  assert.deepEqual(spans[0].marks, [live]);
  assert.equal(spans[0].to, live.at);
  assert.deepEqual(loose, [later, own]);
});

test("a span over midnight is in both days, each with its own part and marks", () => {
  const mark = { at: at(24, 1), kind: "shipped", by: "glow" };
  const { spans } = spansOf({
    closes: [close("glow", at(24, 2), { began: at(23, 22) })],
    marks: [mark],
    now: at(24, 20),
  });
  const [first] = inDay(spans, at(23, 0)),
    [second] = inDay(spans, at(24, 0));
  assert.deepEqual([first.since, first.until, first.cutRight, first.marks], [at(23, 22), at(24, 0), true, []]);
  assert.deepEqual([second.since, second.until, second.cutLeft, second.marks], [at(24, 0), at(24, 2), true, [mark]]);
  assert.deepEqual(inDay(spans, at(22, 0)), []);
});

test("a week shows the hours anything ran in, in round steps, and no fewer than twelve", () => {
  const day = (from, to) => ({ start: at(24, 0), bars: [{ since: from, until: to }] });
  assert.deepEqual(hoursOf([day(at(24, 9, 10), at(24, 17, 40))]), { first: 9, last: 21 });
  assert.deepEqual(hoursOf([day(at(24, 0, 10), at(25, 0))]), { first: 0, last: 24 });
  assert.deepEqual(hoursOf([day(at(24, 22), at(24, 23))]), { first: 12, last: 24 });
  assert.deepEqual(hoursOf([{ start: at(24, 0), bars: [] }]), { first: 9, last: 21 });
});

const bar = (left, right, name = 0) => ({ left, right, name });
test("bars share a line where they fit, their names counted", () => {
  const { placed, lines } = linesOf([bar(0, 10, 50), bar(20, 40), bar(60, 80)]);
  assert.deepEqual(
    placed.map(({ line }) => line),
    [0, 1, 0],
  );
  assert.equal(lines, 2);
  assert.deepEqual(
    placed.map(({ room }) => room),
    [57, Infinity, Infinity],
  );
});

test("on a full day a name is cut before another line is made, and a bar never covers another", () => {
  const { placed, lines } = linesOf([bar(0, 10, 50), bar(20, 40), bar(30, 60)], { most: 1 });
  assert.deepEqual(
    placed.map(({ line }) => line),
    [0, 0, 1],
  );
  assert.equal(lines, 2);
  assert.equal(placed[0].room, 17);
});

test("at the page's edge a name goes in front of its bar, and has only the bar where that's taken", () => {
  const late = linesOf([bar(0, 20), bar(90, 95, 30)], { edge: 100 }).placed[1];
  assert.deepEqual([late.line, late.nameAt, late.room], [0, 60, 30]);
  const { placed, lines } = linesOf([bar(0, 70), bar(90, 95, 30)], { edge: 100, most: 1 });
  assert.deepEqual([lines, placed[1].line, placed[1].nameAt, placed[1].room], [1, 0, 90, 5]);
});

test("one that goes on after a long rest starts when it went back to work, not at its last word", () => {
  const closes = [close("glow", at(23, 18), { began: at(23, 17) })],
    of = (more) =>
      spansOf({ closes, running: [{ by: "glow", born: at(23, 9), ...more }], now: at(24, 16) }).spans.at(-1);
  assert.deepEqual([of({ since: at(24, 15) }).from, of({ since: at(24, 15) }).known], [at(24, 15), true]);
  assert.deepEqual([of({}).from, of({}).known], [at(24, 16), false]);
  assert.equal(of({ born: at(24, 14), since: at(24, 15) }).from, at(24, 14)); // Opened anew under the same name.
});

test("a start from before what's read of the log isn't believed, since a word after it can be missing", () => {
  const { spans } = spansOf({
    closes: [close("glow", at(18, 11), { began: at(10, 9) })],
    running: [{ by: "side", born: at(2, 9), since: at(24, 14) }],
    since: at(18, 0),
    now: at(24, 16),
  });
  assert.deepEqual(
    spans.map(({ from, known }) => [from, known]),
    [
      [at(18, 11), false],
      [at(24, 14), true],
    ],
  );
});

test("the hours take in what no session did, and now", () => {
  const day = { start: at(24, 0), bars: [{ since: at(24, 10), until: at(24, 14) }], loose: [{ at: at(24, 3, 10) }] };
  assert.deepEqual(hoursOf([day]), { first: 3, last: 15 });
  assert.deepEqual(hoursOf([day], at(24, 22)), { first: 3, last: 24 });
  assert.deepEqual(hoursOf([day], at(26, 23)), { first: 3, last: 15 }); // Not a day it shows.
});

test("the hours go by the clock on a day the clocks change", () => {
  const start = at(24, 0);
  assert.equal(hourOf(at(24, 21, 30), start), 21.5);
  assert.equal(hourOf(at(25, 0), start), 24);
});

test("a name that fits neither after its bar nor in front of it stays inside the page", () => {
  const [one] = linesOf([bar(60, 65, 120)], { edge: 100 }).placed;
  assert.deepEqual([one.nameAt, one.room], [60, 40]);
});
