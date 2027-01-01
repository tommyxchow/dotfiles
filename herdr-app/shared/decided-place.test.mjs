import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionFrom, pieceWith } from "./decided-place.js";
import { splitBlocks } from "./markdown.js";

test("a decision leads to the doc its question was in, also as one of several in an entry", () => {
  const entry = {
    id: "e",
    links: ["https://example.com", "/docs/house/plan.md"],
    answers: [
      { id: "54", key: "k54", title: "Grass or metal on the roof?", pick: "b", doc: "/docs/house/plan.md" },
      { id: "55", key: "k55", title: "Where is the pool?", pick: "a", doc: "/docs/pool/plan.md" },
    ],
  };
  assert.deepEqual(decisionFrom(entry, "Where is the pool?"), {
    entry: "e",
    id: "55",
    key: "k55",
    title: "Where is the pool?",
    pick: "a",
    path: "/docs/pool/plan.md",
  });
  assert.deepEqual(decisionFrom(entry, "Something else"), { entry: "e", path: "/docs/house/plan.md" });
  assert.equal(decisionFrom({ id: "own words", links: ["https://example.com"] }).path, null);
  assert.equal(decisionFrom({ id: "a part of it", links: ["/docs/house/plan.md#roof"] }).path, "/docs/house/plan.md");
});

test("a doc rewritten since the answer still leads to the line that says what was picked", () => {
  const blocks = [
    { kind: "text", text: "145a beat it, and so did #45a1b and shots/45a.png." },
    { kind: "h2", text: "The layout you picked" },
    { kind: "text", text: "**45a, on December 31:** the day as a chart." },
    { kind: "text", text: "What should a doc open with? A picture." },
  ];
  assert.equal(pieceWith(blocks, { id: "45", pick: "a" }), 2);
  assert.equal(pieceWith(blocks, { id: "45", pick: "b" }), 2, "the letter can have changed");
  assert.equal(pieceWith(blocks, { id: "21", title: "What should a doc open with?" }), 3, "by its words");
  assert.equal(pieceWith(blocks, { id: "46", title: "Where should it stand?" }), -1);
  const notes = splitBlocks("The house is planned.\n\n## For the next session\n\n- **His picks:** the pool (45a).");
  assert.equal(pieceWith(notes, { id: "45", pick: "a" }), -1, "what's kept for the next agent is no place to land");
  assert.equal(pieceWith([{ kind: "text", text: "1a and more" }], { id: "1", pick: "a" }), -1, "any list has a 1");
});
