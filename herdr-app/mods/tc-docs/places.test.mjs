import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { keepPlace, placeIn, minutesLeft } = await loadMod("tc-docs/places.js");
const text = (name, words = 100) => ({ kind: "text", text: `${name} ${"word ".repeat(words - 1)}`.trim() });
const doc = (names, more = {}) => ({ key: "~/docs/a.md", hash: names.join(), minutes: 10, blocks: names.map((name) => text(name)), ...more });

test("a place is found again in the same doc, and by its words in one saved since", () => {
  host.reset();
  const was = doc(["one", "two", "three", "four"]);
  assert.equal(placeIn(was), null);
  keepPlace(was, { hash: was.hash, piece: 3, share: 0.5, down: 200 });
  assert.deepEqual(placeIn(was), { hash: was.hash, piece: 3, share: 0.5 });
  const saved = doc(["new", "one", "two", "three", "four"]);
  assert.deepEqual(placeIn(saved), { hash: saved.hash, piece: 4, share: 0.5 });
  assert.equal(placeIn(doc(["one", "four"])), null, "its piece is gone, so it opens at the top");
  const alike = doc(["Old:", "one", "Old:", "two", "Old:"]); keepPlace(alike, { hash: alike.hash, piece: 3, share: 0 });
  assert.equal(placeIn({ ...alike, hash: "saved", blocks: [text("new"), ...alike.blocks] }).piece, 4, "of pieces that start alike, the nearest");
  keepPlace(was, null);
  assert.equal(placeIn(was), null);
});

test("what's left goes by the words after the place, for a doc long enough to say so", () => {
  host.reset();
  const long = doc(["one", "two", "three", "four"]), at = (piece, share, d = long) => { keepPlace(d, { hash: d.hash, piece, share }); return minutesLeft(d); };
  assert.equal(minutesLeft(long), null);
  assert.deepEqual([at(3, 0), at(3, 1), at(4, 0.99)], [5, 3, 1]);
  assert.equal(at(1, 0.2), null, "barely begun");
  assert.equal(at(3, 0, { ...long, minutes: 2 }), null, "short");
  assert.equal(at(1, 0.5, { ...long, blocks: [], minutes: 5 }), null, "nothing but a title");
});

test("only the newest places are kept", () => {
  host.reset();
  for (let i = 0; i < 130; i++) keepPlace(doc(["one"], { key: `${i}` }), { hash: "one", piece: 1, share: 0 });
  keepPlace(doc(["one"], { key: "30" }), { hash: "one", piece: 1, share: 0 });
  assert.deepEqual([29, 30, 31, 129].map((key) => Boolean(placeIn(doc(["one"], { key: `${key}` })))), [false, true, true, true]);
});
