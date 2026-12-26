import { test } from "node:test";
import assert from "node:assert/strict";
import { host } from "../test/fake-host.mjs";
import { evenLines, textPx, twoLines, wide, wordLines } from "./lines.js";

test("longer text breaks between words, and keeps every word", () => {
  const { first, rest, cut } = twoLines(
    "reading the sidebar code, then taking a picture of it before drawing",
    12,
    250,
  );
  assert.equal(`${first} ${rest}`, "reading the sidebar code, then taking a picture of it before drawing");
  assert.ok(first && rest);
  assert.equal(cut, false);
});

test("a line too narrow for one emoji doesn't cut it in half", () => {
  assert.equal(twoLines("🚀🚀 go", 12, 5).first, "🚀");
});

test("a text over several lines has them about as long, so none ends with a word or two", () => {
  for (const words of [
    "Wednesday, December 23, 2026 at 10:39pm, 8 minutes ago",
    "Older versions and agents inside tmux may not report it.",
    "It goes once you send or clear what you typed there. After a minute without a key it goes in behind your draft, and both are sent.",
  ]) {
    const lines = evenLines(words, 13, 300),
      wide = lines.map((line) => textPx(line, 13));
    assert.equal(lines.join(" "), words);
    assert.equal(lines.length, Math.ceil(textPx(words, 13) / 300), "in as few lines as it takes");
    assert.ok(Math.max(...wide) <= 300);
    assert.ok(Math.min(...wide) > Math.max(...wide) * 0.6, `${lines.join(" / ")}`);
  }
});

test("words that fit stay on one line, and one too long for any is broken", () => {
  assert.deepEqual(evenLines("Split right", 13, 300), ["Split right"]);
  const path = "C:/Users/someone/Developer/dotfiles/herdr-app/mods/tc-changes/reader-view.test.mjs",
    lines = evenLines(path, 13, 200);
  assert.equal(lines.join(""), path);
  assert.ok(lines.length > 1 && lines.every((line) => textPx(line, 13) <= 200));
});

test("a word too long for a line breaks at its own marks, and the rest stays even", () => {
  const words =
      "Moved here from herdr-app/mods/tc-changes/some/really/long/folder/of/things/reader-view.test.mjs by the last commit",
    lines = evenLines(words, 13, 200);
  assert.equal(lines.join("").replace(/ /g, ""), words.replace(/ /g, ""), "every letter, in order");
  assert.ok(lines.every((line) => wide(line, 13) <= 200));
  assert.ok(textPx(lines.at(-1), 13) > 60, `no word alone at the end of ${JSON.stringify(lines)}`);
  // In another font, by that font's own width.
  const broad = function broad(text) {
    return text.length * 12;
  };
  assert.ok(evenLines(words, 13, 200, broad).every((line) => broad(line) <= 200));
});

test("the same words over the same lines are broken once, as every draw of a row asks again", () => {
  const says = "Each step waits for the one before it, and the last one says what to look at next.",
    first = wordLines(says, 14, 160, 2);
  assert.equal(wordLines(says, 14, 160, 2), first);
  assert.equal(first.length, 2);
  assert.match(first[1], /…$/);
  assert.equal(wordLines(says, 14, 160, 3).length, 3);
  assert.equal(wordLines(says, 14, 90, 2).length, 2);
  assert.notDeepEqual(wordLines(says, 14, 90, 2), first);
});

test("the same words asked for at another room or size aren't given the first answer", () => {
  const words = "one two three four five six seven eight nine ten eleven twelve",
    at = (size, room) => evenLines(words, size, room).length;
  assert.ok(at(13, 100) > at(13, 200));
  assert.ok(at(20, 200) > at(13, 200));
  assert.ok(at(13, 100) > at(13, 200), "and the first still has its own");
});

test("a line in the middle isn't left nearly empty so the last has two words", () => {
  assert.deepEqual(wordLines("Reading how each country rounds", 12, 90, 4), ["Reading how", "each country", "rounds"]);
  assert.deepEqual(wordLines("A second reader goes over the ranking", 12, 100, 4).slice(-2), [
    "goes over",
    "the ranking",
  ]);
});
