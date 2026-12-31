import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { outlineOf, readingAt } = await loadMod("tc-docs/outline.js");
// "2" and "3" are headings of those levels, and "." is a paragraph.
const blocks = [..."2.3.3.2.3.2."].map((c) => ({ kind: { 2: "h2", 3: "h3" }[c] ?? "text" }));
const rows = (section, ...of) =>
  outlineOf(blocks, (at) => at === section, ...of).map(
    ({ at, sub, fresh, state, letter }) =>
      `${at}${sub ? " sub" : ""}${fresh ? " changed" : ""}${state ? ` ${state}` : ""}${letter ? ` ${letter}` : ""}`,
  );

test("a heading says where its questions stand, by the one furthest from done, beside a change", () => {
  const questions = [
    { at: 0, state: "sent" },
    { at: 4, state: "open" },
    { at: 6, state: "picked", letter: "B" },
  ];
  assert.deepEqual(rows(0, { questions }), ["0 open", "2 sub", "4 sub open", "6 picked B", "10"]);
  const picked = questions.map((q) => (q.at === 4 ? { ...q, state: "picked", letter: "A" } : q));
  assert.deepEqual(rows(0, { questions: picked, changed: (i) => i === 7 }), [
    "0 picked A",
    "2 sub",
    "4 sub picked A",
    "6 changed picked B",
    "10",
  ]);
  assert.deepEqual(
    rows(6, {
      questions: [
        { at: 0, state: null },
        { at: 6, state: "sent" },
      ],
    }),
    ["0", "6 sent", "8 sub", "10"],
  );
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

test("a heading the page doesn't draw, over its summary, is listed only with something under it to go to", () => {
  const at = (...kinds) =>
    outlineOf(
      kinds.map((kind) => ({ kind, text: "a" })),
      () => true,
      { over: 0 },
    ).map((row) => row.at);
  assert.deepEqual(at("h2", "text", "h2"), [2]);
  assert.deepEqual(at("h2", "text", "h3", "h2"), [0, 2, 3]);
  const asked = [{ at: 1, state: "open" }];
  assert.deepEqual(outlineOf([{ kind: "h2" }, { kind: "text" }], () => true, { over: 0, questions: asked }).length, 1);
});
