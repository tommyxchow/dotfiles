import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { ChangesBar, stopsIn, placed, barAt, landing } = await loadMod("tc-docs/changes.js");
// "2" and "3" are headings of those levels and "." is a paragraph; a "!" after one says it changed.
const doc = (drawn) => { const parts = drawn.match(/[23.]!?/g); return [parts.map((c, i) => ({ kind: { 2: "h2", 3: "h3" }[c[0]] ?? "text", text: `${c[0]}#${i}` })), parts.map((c) => (c[1] ? [] : null))]; };
const stops = (drawn) => stopsIn(...doc(drawn)).map(({ at, end, lead, name }) => `${lead}>${at}-${end} ${name}`);

test("changes next to each other are one stop, and it lands on the heading right above it", () => {
  assert.deepEqual(stops(".!.!2..!.!.2.!"), ["0>0-1 null", "4>4-5 2#2", "7>8-8 2#7"]);
  assert.deepEqual(stops("2..2."), []);
});

test("a new heading starts another stop, and one with its own sub-heading is one", () => {
  assert.deepEqual(stops("2..!2!.!3!.!"), ["2>2-2 2#0", "3>3-4 2#3", "5>5-6 3#5"]);
  assert.deepEqual(stops("2..!2!3!.!"), ["2>2-2 2#0", "3>3-5 3#4"]);
});

test("one drawn with no height can't be gone to", () => {
  const all = stopsIn(...doc("2.!..!")), tops = [0, 100, 130, 130, 200, 260]; // The header, then each block, then the end.
  assert.deepEqual(placed(all, tops).map(({ at, top, from, bottom }) => [at, top, from, bottom]), [[3, 200, 200, 260]]);
});

// Four stops, 40 tall, in a view of 300.
const four = [100, 500, 900, 1300].map((top) => ({ top, from: top, bottom: top + 40 }));
const says = (at, y, tall = 300) => { const now = barAt(four, at, y, tall); return now && [now.at, now.back, now.next]; };

test("with every change on the screen, down starts at the first", () => {
  assert.deepEqual(says(-1, 0, 1400), [-1, -1, 0]);
  assert.deepEqual(says(-1, 0, 1310), [-1, -1, 3], "the last is cut off");
  assert.deepEqual(says(3, 0, 1400), [3, 2, -1], "and goes on from one stepped to");
});

test("the arrows go to the nearest change off the screen, until one is stepped to", () => {
  assert.deepEqual(says(-1, 0), [-1, -1, 1], "the first is in view as it opens, so it's been seen");
  assert.deepEqual(says(-1, 200), [-1, 0, 1]);
  assert.deepEqual(says(-1, 640), [-1, 1, 3], "between two, with one in view");
  assert.deepEqual(says(-1, 1250), [-1, 2, -1]);
  assert.deepEqual([says(0, 0), says(1, 400), says(3, 1200)], [[0, -1, 1], [1, 0, 2], [3, 2, -1]]);
});

test("a change mostly past an edge counts as off the screen", () => {
  assert.deepEqual([says(-1, 114), says(-1, 115)], [[-1, -1, 1], [-1, 0, 1]], "26 of its 40 left at the top");
});

test("down goes to a change that's cut off at the bottom, not past it", () => {
  assert.deepEqual([says(-1, 240), says(-1, 239)], [[-1, 0, 2], [-1, 0, 1]]);
});

test("a change lands a quarter down, and a tall one high enough to show its end", () => {
  assert.equal(landing({ from: 500, bottom: 540 }, 800), 200);
  const high = landing({ from: 500, bottom: 1100 }, 800);
  assert.ok(high > 24 && high < 200 && high + 600 < 800);
  assert.equal(landing({ from: 500, bottom: 3000 }, 800), 24, "with one that can't fit, its start is what shows");
});

test("a pane with room for only the heading above a change still steps on from it", () => {
  const [blocks, pieces] = doc("2.!..2.!"), bar = new ChangesBar(), tops = [0, 100, 280, 320, 600, 900, 1080, 1120]; // Each heading is 180 tall.
  const look = (y) => bar.look({ blocks }, pieces, { tops, y, tall: 200 }, false);
  const first = look(0); bar.step(first.stops, 0, () => {});
  assert.deepEqual([look(70).at, look(70).next], [0, 1]);
  assert.equal(look(500).at, -1, "until it's scrolled away from");
});

test("the TL;DR's changes are a stop of their own, where the card has them", () => {
  const [blocks, pieces] = doc("..!.!.!2.!"), all = stopsIn(blocks, pieces, { at: 0, to: 3 });
  assert.deepEqual(all.map(({ at, end, name }) => [at, end, name]), [[1, 2, "TL;DR"], [3, 3, null], [5, 5, "2#4"]]);
  const tops = [0, 400, 400, 400, 400, 430, 460, 490], card = (at) => (at < 3 ? { top: 200 + 50 * at, tall: 50 } : null);
  assert.deepEqual(placed(all, tops, card).slice(0, 2).map(({ top, from, bottom }) => [top, from, bottom]), [[250, 250, 350], [400, 400, 430]]);
});
