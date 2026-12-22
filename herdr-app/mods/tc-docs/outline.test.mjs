import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { outlineOf, readingAt, isNewSection } = await loadMod("tc-docs/outline.js");
// "2" and "3" are headings of those levels, and "." is a paragraph.
const blocks = [..."2.3.3.2.3.2."].map((c) => ({ kind: { 2: "h2", 3: "h3" }[c] ?? "text" }));
const rows = (section, ...of) => outlineOf(blocks, (at) => at === section, ...of).map(({ at, sub, fresh, answered }) => `${at}${sub ? " sub" : ""}${fresh ? " changed" : ""}${answered ? " answered" : ""}`);

test("only the section being read lists its sub-headings", () => {
  assert.deepEqual(rows(0), ["0", "2 sub", "4 sub", "6", "10"]);
  assert.deepEqual(rows(6), ["0", "6", "8 sub", "10"]);
  assert.deepEqual(rows(10), ["0", "6", "10"]);
});

test("a heading is marked for a change anywhere under it, and a sub-heading only for its own", () => {
  assert.deepEqual(rows(0, { changed: (i) => i === 5 }), ["0 changed", "2 sub", "4 sub changed", "6", "10"]);
  assert.deepEqual(rows(0, { changed: (i) => i === 11 }), ["0", "2 sub", "4 sub", "6", "10 changed"]);
});

test("a check means every question under it is answered, and it says so beside a change", () => {
  const questions = [{ at: 0, answered: true }, { at: 4, answered: false }, { at: 6, answered: true }];
  assert.deepEqual(rows(0, { questions }), ["0", "2 sub", "4 sub", "6 answered", "10"]);
  assert.deepEqual(rows(0, { questions: questions.map((q) => ({ ...q, answered: true })), changed: (i) => i === 7 }), ["0 answered", "2 sub", "4 sub answered", "6 changed answered", "10"]);
});

test("a heading with a question under it says so before it's answered, so its check has room from the start", () => {
  const asks = (answered) => outlineOf(blocks, (at) => at === 0, { questions: [{ at: 4, answered }] }).filter((row) => row.asks).map(({ at }) => at);
  assert.deepEqual([asks(false), asks(true)], [[0, 4], [0, 4]]);
});

test("the place being read is the last headings passed, and the first section before any", () => {
  assert.deepEqual([0, 1, 3, 5, 6, 9].map((last) => Object.values(readingAt(blocks, last))), [[0, -1], [0, -1], [0, 2], [0, 4], [6, -1], [6, 8]]);
  assert.deepEqual(readingAt([{ kind: "text" }, ...blocks], 0), { section: 1, sub: -1 });
  assert.deepEqual(readingAt([{ kind: "text" }], 0), { section: -1, sub: -1 });
});

test("a section is new when all of it is, and one inside a new one isn't said to be again", () => {
  const news = (...at) => blocks.map((_block, i) => i).filter((i) => isNewSection(blocks.map((block) => ({ ...block, text: "a" })), i, (one) => at.includes(one)));
  assert.deepEqual(news(6, 7, 8, 9), [6]);
  assert.deepEqual(news(2, 3), [2], "a new smaller one in an old section is");
  assert.deepEqual(news(6, 7), [], "a new heading over text that was there isn't");
});
