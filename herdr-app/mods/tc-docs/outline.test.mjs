import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { outlineOf, readingAt } = await loadMod("tc-docs/outline.js");
// "2" and "3" are headings of those levels, and "." is a paragraph.
const blocks = [..."2.3.3.2.3.2."].map((c) => ({ kind: { 2: "h2", 3: "h3" }[c] ?? "text" }));
const rows = (section, ...of) =>
  outlineOf(blocks, (at) => at === section, ...of).map(
    ({ at, sub, fresh, answered }) =>
      `${at}${sub ? " sub" : ""}${fresh ? " changed" : ""}${answered ? " answered" : ""}`,
  );

test("a check means every question under it is answered, and it says so beside a change", () => {
  const questions = [
    { at: 0, answered: true },
    { at: 4, answered: false },
    { at: 6, answered: true },
  ];
  assert.deepEqual(rows(0, { questions }), ["0", "2 sub", "4 sub", "6 answered", "10"]);
  assert.deepEqual(rows(0, { questions: questions.map((q) => ({ ...q, answered: true })), changed: (i) => i === 7 }), [
    "0 answered",
    "2 sub",
    "4 sub answered",
    "6 changed answered",
    "10",
  ]);
});

test("the place being read is the last headings passed, and the first section before any", () => {
  assert.deepEqual(
    [0, 1, 3, 5, 6, 9].map((last) => Object.values(readingAt(blocks, last))),
    [
      [0, -1],
      [0, -1],
      [0, 2],
      [0, 4],
      [6, -1],
      [6, 8],
    ],
  );
  assert.deepEqual(readingAt([{ kind: "text" }, ...blocks], 0), { section: 1, sub: -1 });
  assert.deepEqual(readingAt([{ kind: "text" }], 0), { section: -1, sub: -1 });
});
