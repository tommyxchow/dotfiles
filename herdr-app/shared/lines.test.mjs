import { test } from "node:test";
import assert from "node:assert/strict";
import { twoLines } from "./lines.js";

test("text that fits stays on one line", () => {
  assert.deepEqual(twoLines("Running the tests", 12, 280), { first: "Running the tests", rest: "", cut: false });
});

test("longer text breaks between words, and keeps every word", () => {
  const { first, rest, cut } = twoLines("reading the sidebar code, then taking a picture of it before drawing", 12, 250);
  assert.equal(`${first} ${rest}`, "reading the sidebar code, then taking a picture of it before drawing");
  assert.ok(first && rest);
  assert.equal(cut, false);
});

test("text past two lines says it's cut, so its row can show the whole of it on hover", () => {
  assert.equal(twoLines("word ".repeat(60).trim(), 12, 250).cut, true);
});

test("a word longer than the line, like a path, breaks inside itself instead of leaving the first line empty", () => {
  const path = "C:/Users/someone/Developer/project/packages/interface/src/components/settings-page.tsx";
  const { first, rest } = twoLines(path, 12, 200);
  assert.equal(first + rest, path);
  assert.ok(first.length > 20);
});

test("line breaks and runs of spaces read as one space", () => {
  assert.equal(twoLines("one\n  two", 12, 280).first, "one two");
});

test("wide scripts and emoji count as wide, so the first line doesn't run over", () => {
  assert.ok(twoLines("設定ページを別のファイルに移動してからテストを実行しています", 12, 200).first.length <= 16);
});

test("what leads the first line takes its room there and none from the second", () => {
  const says = "reading the sidebar code before the tests";
  assert.ok(twoLines(says, 12, 250, 80).first.length < twoLines(says, 12, 250).first.length);
  assert.ok(twoLines(says, 12, 250).first.length > twoLines(says, 12, 150).first.length);
});

test("a first word that doesn't fit beside what leads the line goes under it, whole", () => {
  assert.deepEqual(twoLines("Refactoring it", 12, 90, 70), { first: "", rest: "Refactoring it", cut: false });
});

test("no words take no line, however narrow", () => {
  assert.deepEqual(twoLines("", 12, -10), { first: "", rest: "", cut: false });
});

test("a line too narrow for one emoji doesn't cut it in half", () => {
  assert.equal(twoLines("🚀🚀 go", 12, 5).first, "🚀");
});
