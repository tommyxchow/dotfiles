import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { boxesOf, runsOf, placeIn } = await loadMod("../shared/word-boxes.js");

// Every letter 10 wide and every line 20 high, in `wide` letters to a line, with a bullet 2 letters wide before the words. The space after a
// word has to fit too, as in Herdr (seen in 0.1.21's window, 2026-12-26).
const bare = (words) => words.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "");
const layer =
  (wide, asked = []) =>
  async (list) =>
    list.map((ask) => {
      asked.push(ask);
      const inset = /^- /.test(ask.words) ? 2 : 0,
        all = bare(ask.words.replace(/^- /, "")).split(" "),
        lines = [""];
      for (const [i, word] of all.entries()) {
        const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word,
          space = i < all.length - 1 ? 1 : 0;
        if (ask.wide || longer.length + inset + space <= wide) lines[lines.length - 1] = longer;
        else lines.push(word);
      }
      return { width: 10 * (inset + Math.max(...lines.map((line) => line.length))), height: 20 * lines.length };
    });
// `words` marked in `source`, wherever they are in its Markdown.
const boxes = async (source, words, { wide = 20, room = 10 * wide, asked = [] } = {}) => {
  const from = source.indexOf(words),
    pick = (said) => [{ from: placeIn(said, from), to: placeIn(said, from + words.length) }];
  const found = await boxesOf(source, pick, layer(wide, asked), room);
  return found?.map(({ x, y, width }) => [x, y, width]);
};

test("a place in the source is one in the words as they're drawn, past bold, code and links", () => {
  const source = "- One **two** `three` [four](a.md) five",
    said = runsOf(source);
  assert.equal(said.text, "One two three four five");
  for (const word of ["One", "two", "three", "four", "five"])
    assert.equal(placeIn(said, source.indexOf(word)), said.text.indexOf(word), word);
  assert.equal(placeIn(said, source.indexOf("**two")), 4, "on the stars before a word");
  assert.equal(placeIn(said, source.length), said.text.length);
});

test("words are found on the line they're on, over a break and after a bullet", async () => {
  // "An order placed" / "after 3pm counts" / "from the morning."
  const said = "An order placed after 3pm counts from the morning.";
  assert.deepEqual(await boxes(said, "3pm", { wide: 17 }), [[60, 20, 30]]);
  assert.deepEqual(await boxes(said, "placed after 3pm", { wide: 17 }), [
    [90, 0, 60],
    [0, 20, 90],
  ]);
  assert.deepEqual(await boxes("- A **carrier** with no answer", "carrier", { wide: 17 }), [[40, 0, 70]]);
});

test("a sign by itself isn't taken for the start of a quote or a list as it's laid out", async () => {
  const asked = [];
  const lay = (list) => {
    asked.push(...list.map(({ words }) => words));
    return layer(400)(list);
  };
  const at = "Keep it at > 3 bar, or - as said - at 2. for now.";
  await boxesOf(
    at,
    () => [">", "- as", "2. for"].map((its) => ({ from: at.indexOf(its), to: at.indexOf(its) + its.length })),
    lay,
  );
  assert.deepEqual(
    [">", "- as", "2. for"].filter((its) => asked.includes(its)),
    [],
  );
  assert.deepEqual(
    ["\\>", "\\- as", "2\\. for"].filter((its) => !asked.includes(its)),
    [],
  );
});

test("a word that only fits without the space after it goes to the next line, as it does on the page", async () => {
  // "One two" is seven letters, and eight with the space after it.
  assert.deepEqual(await boxes("One two three", "two", { wide: 8 }), [[40, 0, 30]]);
  assert.deepEqual(await boxes("One two three", "two", { wide: 7 }), [[0, 20, 30]]);
  assert.deepEqual(await boxes("One two three", "two", { wide: 7, room: null }), [[0, 20, 30]]);
  assert.deepEqual(await boxes("One two", "two", { wide: 7 }), [[40, 0, 30]], "and at the end there's none");
});

test("knowing how wide the paragraph is, only a few places are laid out, and the boxes are the same", async () => {
  const said = Array.from({ length: 24 }, (_, i) => `the word ${i} goes on`).join(" "),
    few = [],
    all = [];
  assert.deepEqual(
    await boxes(said, "word 20", { wide: 60, asked: few }),
    await boxes(said, "word 20", { wide: 60, asked: all, room: null }),
  );
  assert.ok(few.length < all.length / 2, `${few.length} of ${all.length}`);
});

test("a guess that's off is found out, and every place is asked about", async () => {
  const said = "iiiiii iiii WWWWWWWWWW iiii WWWW iiiiiiii WWW iiiiii WWWWWW iii iiii";
  assert.deepEqual(await boxes(said, "WWWWWW iii"), await boxes(said, "WWWWWW iii", { room: null }));
});

test("where words were taken out is a box with no width, at the end of the word before", async () => {
  const source = "One two three four",
    found = await boxesOf(source, () => [{ from: 7, to: 7 }], layer(40), 400);
  assert.deepEqual(
    found.map(({ x, width }) => [x, width]),
    [[70, 0]],
  );
});

test("a paragraph that can't be laid out in pieces says so", async () => {
  assert.equal(await boxesOf("A line\n\n![a](b.png)", () => [{ from: 0, to: 2 }], layer(20), 200), null);
});
