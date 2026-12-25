// node --test herdr-app/mods/tc-files/edit.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { asSaved, bothIn, byWord, differs, indentOf, lastChanged, places, stretch, versus } from "./edit.js";

test("a file keeps the line endings it has, and one with both keeps each line's", () => {
  assert.equal(asSaved("a\r\nnew\nb\r\n", "a\r\nb\r\n"), "a\r\nnew\r\nb\r\n");
  assert.equal(asSaved("a\nnew\r\nb\n", "a\nb\n"), "a\nnew\nb\n");
  assert.equal(asSaved("a\r\nnew\nb\n", "a\r\nb\n"), "a\r\nnew\nb\n");
  assert.equal(asSaved("\uFEFFa\r\n\n", "\uFEFFa\r\n"), "\uFEFFa\r\n\r\n", "its first mark stays too");
});

const put = (now, { start, end, words }) => now.slice(0, start) + words + now.slice(end);
test("only what differs is replaced, and never half an emoji", () => {
  assert.deepEqual(stretch("one x two", "one two"), { start: 4, end: 6, words: "" });
  assert.deepEqual(stretch("aa", "aaa"), { start: 2, end: 2, words: "a" }, "the same letter again isn't counted twice");
  // The two share their first half.
  assert.deepEqual(stretch("a😀b", "a😁b"), { start: 1, end: 3, words: "😁" });
  // And these their last.
  const [a, b] = ["x\u{1F600}y", "x\u{1FA00}y"];
  assert.equal(put(a, stretch(a, b)), b);
  assert.deepEqual(stretch(a, b), { start: 1, end: 3, words: "\u{1FA00}" });
  for (const [now, next] of [
    ["", "words"],
    ["words", ""],
    ["same", "same"],
    ["abab", "ab"],
  ])
    assert.equal(put(now, stretch(now, next)), next);
});

test("Tab goes in as the file already has it", () => {
  assert.deepEqual(indentOf("a {\n\tb\n\t\tc\n}\n"), { size: 4, hard: true });
  assert.deepEqual(indentOf("def a():\n    b\n    if c:\n        d\n"), { size: 4, hard: false });
  assert.deepEqual(indentOf("/**\n * words\n */\na {\n  b {\n    c\n  }\n}\n"), { size: 2, hard: false });
  assert.deepEqual(indentOf(""), { size: 2, hard: false });
});

// Every place put back in gives the other text, whatever the two are.
const rebuilt = (before, found) => {
  const lines = before.split("\n");
  for (const { from, to, lines: put } of [...found].reverse()) lines.splice(from, to - from, ...put);
  return lines.join("\n");
};
test("the places two texts differ add up to the other text", () => {
  let seed = 7;
  const next = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let i = 0; i < 400; i++) {
    const text = () => Array.from({ length: next(12) }, () => "abc"[next(3)]).join("\n");
    const [a, b] = [text(), text()],
      found = places(a, b);
    assert.equal(rebuilt(a, found), b, JSON.stringify([a, b]));
    assert.ok(
      found.every((one, k) => !k || one.from > found[k - 1].to),
      "each is apart from the last",
    );
  }
  const long = (from) => Array.from({ length: 1500 }, (_, i) => `${from} ${i}`).join("\n");
  assert.equal(rebuilt(long("a"), places(long("a"), long("b"))), long("b"));
});

test("two changes go together only where they're in lines apart", () => {
  const base = "1\n2\n3\n4\n5\n";
  assert.equal(bothIn(base, "1\nmine\n3\n4\n5\n", "1\n2\n3\n4\ntheirs\n"), "1\nmine\n3\n4\ntheirs\n");
  assert.equal(bothIn(base, "0\n1\n2\n3\n4\n5\n", "1\n2\n3\n5\n"), "0\n1\n2\n3\n5\n");
  assert.equal(bothIn(base, "1\nmine\n3\n4\n5\n", "1\ntheirs\n3\n4\n5\n"), null, "the same line");
  assert.equal(bothIn(base, "1\nmine\n3\n4\n5\n", "1\n2\ntheirs\n4\n5\n"), null, "the next line");
  assert.equal(bothIn(base, "1\n2\nmine\n3\n4\n5\n", "1\n2\ntheirs\n3\n4\n5\n"), null, "between the same two");
  assert.equal(bothIn(base, "1\nsame\n3\n4\n5\n", "1\nsame\n3\n4\nmore\n"), "1\nsame\n3\n4\nmore\n", "the same change");
  // Whatever the two did, neither side's own new words go missing.
  let seed = 3;
  const next = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let i = 0; i < 400; i++) {
    const from = Array.from({ length: 8 }, (_, k) => `line ${k}`);
    const with_ = (word) => from.toSpliced(next(8), next(2), word).join("\n");
    const both = bothIn(from.join("\n"), with_("mine"), with_("theirs"));
    if (both !== null) for (const word of ["mine", "theirs"]) assert.equal(both.split(word).length, 2, both);
  }
});

test("both versions of a place, with the line it's on", () => {
  assert.deepEqual(versus("a\r\nb\r\nc\r\n", "a\r\nB\r\nB2\r\nc\r\nd\r\n"), [
    { disk: { line: 2, lines: ["b"] }, yours: { line: 2, lines: ["B", "B2"] } },
    { disk: { line: 4, lines: [] }, yours: { line: 5, lines: ["d"] } },
  ]);
  assert.deepEqual(differs("return false;", "return f;"), [8, 12]);
  assert.equal(differs("a", undefined), null);
});

test("where words were typed last is found whatever the line endings", () => {
  assert.equal(lastChanged("one\ntwo\n", "one\ntXwo\n"), 6);
  assert.equal(lastChanged("one\r\ntwo\r\nthree\r\n", "one\r\ntXwo\r\nthree\r\n"), 7);
  assert.equal(lastChanged("one\r\ntwo\r\n", "oneX\r\ntwo\r\n"), 4);
  assert.equal(lastChanged("one\r\ntwo\r\n", "one\r\nnew\r\ntwo\r\n"), 10);
});

test("a long line breaks between words, whatever colors a word has", () => {
  const pieces = ["  ", "const", " x = rows.", "find", "((row) =>"].map((text, kind) => ({ text, kind }));
  assert.deepEqual(
    byWord(pieces).map((word) => word.map(({ text }) => text)),
    [["  "], ["const", " "], ["x "], ["= "], ["rows.", "find", "((row) "], ["=>"]],
  );
});
