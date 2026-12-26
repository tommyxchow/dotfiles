// What stands beside a doc's changes, and what they're called.
// Run: node --test herdr-app/mods/tc-docs/was-view.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { find, kids, loadMod, style, text, theme } from "../../test/fake-host.mjs";

const { Seen, beforeRows, gistOf, gonePart, goneRows, headsIn, kindOf, marksIn, noteRoom, notes, notesOf } =
    await loadMod("tc-docs/was-view.js"),
  { whatChanged, LOST } = await loadMod("tc-docs/was.js"),
  { dress } = await loadMod("../shared/look.js");
// Real colors, since a mark's are mixed from them.
const real = JSON.parse(readFileSync(new URL("../../themes/tidy-dark.json", import.meta.url), "utf8")),
  colors = { background: real.background, unread_wash: undefined, ...real.colors };
const t = dress(new Proxy(theme(), { get: (its, name) => (name in colors ? colors[name] : its[name]) })),
  p = (text, kind = "text") => ({ kind, text });

test("the margin has notes only where a few words fit on a line of it", () => {
  assert.equal(noteRoom(60), 0);
  assert.ok(noteRoom(170) >= 88);
  assert.equal(noteRoom(900), noteRoom(2000), "and never a column of its own");
});

const box = (y, was, first = true) => ({ y, height: 26, first, look: { was } });
const drawn = (boxes, room = 150) => notes(t, "n", notesOf(boxes), room);
test("each old word stands level with its line, and two on one line are under each other", () => {
  assert.deepEqual(
    drawn([box(26, "5pm"), box(0, "a day"), box(26, "more", false), box(0, "")]).map((n) => [style(n, "top"), text(n)]),
    [
      [4, "a day"],
      [30, "5pm"],
    ],
  );
  const [both] = drawn([box(0, "one"), box(0, "two")]);
  assert.deepEqual(kids(both).map(text), ["one ·", "two"], "with a sign that it's two");
});

test("a sign by itself isn't crossed out, since a line through it hides which one it was", () => {
  const isCrossed = (was) => kids(drawn([box(0, was)])[0])[0].calls.some(([name]) => name === "line_through");
  assert.deepEqual([isCrossed("5pm"), isCrossed("✅"), isCrossed(">")], [true, false, false]);
});

test("a note never runs into the next line's, and what's cut off is in its tooltip", () => {
  const long = "a good many words that take up more than one line of a narrow margin",
    [first, last] = drawn([box(0, long), box(26, long)]);
  assert.equal(kids(first).length, 1, "one line, since the next has a note of its own");
  assert.equal(kids(last).length, 2);
  for (const note of [first, last]) assert.ok(note.tip);
});

test("a heading that was taken out speaks for what stood under it", () => {
  assert.deepEqual(
    goneRows([p("Costs", "h2"), p("One."), p("Two."), p("**Late** mails", "h3")]).map(({ text, more }) => [text, more]),
    [
      ["Costs", 2],
      ["Late mails", 0],
    ],
  );
  const part = gonePart(
    t,
    "g",
    [1, 2, 3, 4, 5].map((n) => p(`Line ${n}.`)),
    700,
    true,
  );
  assert.match(text(part), /Taken out.*Line 1\..*Line 2\..*and 3 more/s);
  assert.equal(find(part, "g-gone-2"), null);
});

test("a paragraph written anew has its old words under it only where the margin has no room", () => {
  const was = { marks: [[]], whole: ["What it **was**."] },
    rows = (room, kind = "text") => beforeRows(was, 0, p("All of it is new.", kind), room).map(({ text }) => text);
  assert.deepEqual([rows(0), rows(140), rows(0, "image")], [["What it was."], [], []]);
});

test("with no margin what stood in code, or in words that can't be laid out, is under them", () => {
  const rows = (piece, was, room = 0) =>
    beforeRows({ marks: [[{ from: 0, to: 3, was, small: false }]], whole: [null] }, 0, piece, room).map(
      ({ text }) => text,
    );
  assert.deepEqual(rows(p("sh\nrun b", "code"), "run a"), ["run a"]);
  assert.deepEqual(rows(p("> Said twice."), "once"), ["once"]);
  assert.deepEqual(rows(p("Said twice."), "once"), [], "it's in the tooltip there");
  assert.deepEqual(rows(p("> Said twice."), "once", 140), [], "and in the margin");
});

test("a table says every value it had, a moved date too", () => {
  const [table, before] = ["12/31", "12/24"].map((day) =>
    p(`| What | When |\n| --- | --- |\n| Launch | ${day} |`, "table"),
  );
  assert.deepEqual(beforeRows(whatChanged([before], [table]), 0, table, 140), [
    { kind: "cell", text: "12/24", of: "Launch, When" },
  ]);
});

const kind = (old, now) => {
  const was = whatChanged(old, now);
  for (const at of was.gone.keys()) was.pieces[Math.min(at, now.length - 1)] ??= LOST;
  return kindOf({ at: 0, end: now.length - 1 }, was.pieces, was);
};
test("a stop says what kind of change it is", () => {
  assert.equal(kind([p("Costs $4 now.")], [p("Costs $6 now.")]), "Reworded");
  assert.equal(kind([p("Costs more now.")], [p("Costs more, now.")]), "Small change");
  assert.equal(kind([p("Due 12/24.")], [p("Due 12/31.")]), "Date moved");
  assert.equal(kind([p("Never do it."), p("Costs more now.")], [p("Costs more, now.")]), "Taken out");
  assert.equal(kind([p("Never do it."), p("Costs $4 now.")], [p("Costs $6 now.")]), "Changed");
  assert.equal(kind([p("It goes on.")], [p("It goes on, with all of these words.")]), "Added to");
  assert.equal(kind([p("Stays."), p("Goes.")], [p("Stays.")]), "Taken out");
  assert.equal(kind([p("Stays.")], [p("Stays."), p("Comes.")]), "New");
  assert.equal(kind([p("Costs $4 now."), p("Goes.")], [p("Costs $6 now."), p("Brand new here.")]), "Changed");
  assert.equal(kindOf({ at: 0, end: 0 }, [[[0, 3]]], undefined), "Changed", "with no old words to go by");
  assert.equal(kindOf({ at: 0, end: 0 }, [[]], undefined), "Changed", "nor is it known to be new then");
});

test("the card says a changed number before any other word", () => {
  const now = [p("The slowest one, for $65 a month."), p("As it was.")],
    was = whatChanged([p("The fastest one, for $40 a month."), p("As it was.")], now),
    { was: before, now: after } = gistOf({ at: 0, end: 0 }, now, was);
  assert.deepEqual([before, after], ["$40", "$65"]);
  assert.equal(gistOf({ at: 1, end: 1 }, now, was), null);
});

test("the card says a date that moved, after any number", () => {
  const says = (was, now) => {
    const { was: before, now: after } = gistOf({ at: 0, end: 0 }, [p(now)], whatChanged([p(was)], [p(now)]));
    return [before, after];
  };
  assert.deepEqual(says("Due Friday at the desk.", "Due Monday at the desk."), ["Friday", "Monday"]);
  assert.deepEqual(says("Due Friday, and it costs $40.", "Due Monday, and it costs $65."), ["$40", "$65"]);
});

test("the card and the bar say it first when the advice moved to another choice", () => {
  const old = [p("- **1a. Nothing.** Recommended: it's quiet for 5 days."), p("- **1b. Mail them.** One more mail.")],
    now = [p("- **1a. Nothing.** It's quiet for 7 days."), p("- **1b. Mail them.** Recommended: one more mail.")],
    was = whatChanged(old, now),
    all = { at: 0, end: 1 };
  assert.deepEqual(gistOf(all, now, was), { of: "Recommended", was: "A", now: "B" });
  assert.deepEqual(gistOf({ at: 0, end: 0 }, now, was), { of: "Recommended", was: "A", now: "" });
  assert.equal(kindOf(all, was.pieces, was), "New advice");
});

test("a doc that's mostly new names its sections: new, gone and the same", () => {
  const now = [p("Kinds", "h2"), p("All of it."), p("Who", "h2"), p("The desk.")],
    was = whatChanged(
      [p("Today", "h2"), p("Other words entirely."), p("Hours", "h2"), p("Nine to five."), ...now.slice(2)],
      now,
    );
  assert.equal(
    headsIn(now, was, (i) => `[${now[i].text}]`),
    "New: [Kinds]. Taken out: ~~Today~~, ~~Hours~~. Not changed: [Who].",
  );
});

test("a mark in a table is strong by itself while it's to be read, since only one color goes there", () => {
  const parts = [{ from: 0, to: 3, was: "$4", small: false }],
    color = (wet) => marksIn(t, parts, [[0, 3]], wet, true)[0][2];
  assert.notEqual(color(true), color(false));
});

// A clock for `seen.watch`, whose turns come when it's told to.
function clock() {
  const cx = { drawn: 0, next: null, notify: () => cx.drawn++ };
  cx.timer = { after: (_ms, turn) => (cx.next = turn) };
  cx.pass = (times) => {
    for (let i = 0; i < times && cx.next; i++) {
      const turn = cx.next;
      cx.next = null;
      turn(cx);
    }
  };
  return cx;
}
test("a change counts as seen after a moment on screen, and the page is drawn again just for that", () => {
  const seen = new Seen(),
    pieces = [[[0, 1]], null, []],
    cx = clock();
  let view = [0];
  seen.watch(pieces, () => view, cx);
  cx.pass(4);
  assert.deepEqual([seen.has(pieces, 0), cx.drawn], [false, 0]);
  cx.pass(1);
  assert.deepEqual([seen.has(pieces, 0), seen.has(pieces, 2), cx.drawn], [true, false, 1]);
  assert.equal(seen.all(pieces, { at: 0, end: 1 }), true);
  view = null; // Nobody's at it.
  seen.watch(pieces, () => view, cx);
  cx.pass(20);
  assert.equal(seen.has(pieces, 2), false);
  view = [2];
  cx.pass(5);
  assert.equal(seen.has(pieces, 2), true);
  seen.watch(pieces, () => view, cx);
  assert.equal(cx.next, null, "nothing left to look for");
  assert.equal(seen.has([...pieces], 0), false, "another version starts over");
});

test("the change you step to is bright again for a moment, and still counts as seen", () => {
  const seen = new Seen(),
    pieces = [[[0, 1]], null, []],
    cx = clock();
  let view = [0, 2];
  seen.watch(pieces, () => view, cx);
  cx.pass(5);
  assert.deepEqual([seen.wet(pieces, 0), cx.next], [false, null], "all seen, and nothing left to look for");
  seen.light(pieces, { at: 0, end: 1 });
  assert.deepEqual([seen.wet(pieces, 0), seen.wet(pieces, 2), seen.has(pieces, 0)], [true, false, true]);
  view = null; // On the way there.
  seen.watch(pieces, () => view, cx);
  cx.pass(8);
  assert.equal(seen.wet(pieces, 0), true);
  view = [0];
  cx.pass(5);
  assert.equal(seen.wet(pieces, 0), false);
  seen.light(pieces, { at: 0, end: 1 });
  view = [2]; // Scrolled away from.
  seen.watch(pieces, () => view, cx);
  cx.pass(1);
  assert.deepEqual([seen.wet(pieces, 0), cx.next], [false, null]);
});
