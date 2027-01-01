import { test } from "node:test";
import assert from "node:assert/strict";
import { lineOf, lineSoon, linesFor } from "./found-line.js";
import { Words, look, newSpots, spotsIn } from "./words.js";

const HOUR = 3_600_000,
  NOW = Date.UTC(2026, 10, 20);
// Each as [title, text, hours ago], or a thing with more.
const made = (things) => {
  const words = new Words();
  for (const [i, one] of things.entries()) {
    const thing = Array.isArray(one) ? { title: one[0], text: one[1] ?? "", at: NOW - (one[2] ?? i) * HOUR } : one;
    words.add({ key: thing.title, ...thing });
  }
  return words;
};
const titles = (words, query) => (look(query, [words])?.by[0] ?? []).map(({ thing }) => thing.title),
  sorted = (words, query) => titles(words, query).sort();

test("every form of a word brings the same things, the one as typed first", () => {
  const words = made([
    ["One", "He reviewed it"],
    ["Two", "Three reviews came"],
    ["Three", "The review is done"],
    ["Four", "Ask the reviewer"],
    ["Previews", ""],
    ["Five", "Nothing here"],
  ]);
  const all = ["Four", "One", "Previews", "Three", "Two"];
  for (const typed of ["review", "reviews", "reviewed", "reviewing"])
    assert.deepEqual(sorted(words, typed), all, typed);
  const body = (typed) => titles(words, typed).filter((title) => title !== "Previews")[0];
  assert.deepEqual([body("reviews"), body("review"), body("reviewed")], ["Two", "Three", "One"]);
});

test("a form is never so loose that another word is one", () => {
  const words = made([
    ["Us", "Let us know, it's new to us"],
    ["Using", "Using the oven"],
    ["News", "Read the news"],
    ["Mouse", "A mouse"],
  ]);
  assert.deepEqual(titles(words, "using"), ["Using"]);
  assert.deepEqual(titles(words, "news"), ["News"]);
});

test("a slip finds the word it's near, only from five letters on, and after what was typed right", () => {
  const words = made([
    ["Wall", "A picture on it", 1],
    ["Frame", "Two pictures", 2],
    ["Note", "Someone wrote pictrue here", 9],
    ["Tea", "A cup of tea"],
  ]);
  assert.deepEqual(titles(words, "pictrue"), ["Note", "Wall", "Frame"]);
  assert.deepEqual(titles(words, "pivture"), ["Wall", "Frame"]);
  assert.deepEqual(titles(words, "pivtu"), ["Wall", "Frame"], "and while it's being typed");
  assert.deepEqual(titles(words, "tae"), []);
  assert.deepEqual(titles(words, "cpu"), []);
});

test("a word that's in a few things as typed brings nothing that's only near it", () => {
  const words = made([
    ["A", "a theme"],
    ["B", "the themes"],
    ["C", "theme"],
    ["D", "Over there, these are them"],
    ["E", "five lines"],
    ["F", "two lanes"],
  ]);
  assert.deepEqual(sorted(words, "theme"), ["A", "B", "C"]);
  assert.deepEqual(titles(words, "lanes"), ["F"]);
});

test("one word and two find each other, in every form, but not two that stand apart", () => {
  const words = made([
    ["One", "The sidebar folds"],
    ["Two", "The side bar folds"],
    ["Three", "Both side-bars fold"],
    ["Four", "A bar on the other side"],
  ]);
  assert.deepEqual(sorted(words, "sidebar"), ["One", "Three", "Two"]);
  assert.deepEqual(sorted(words, "sidebars"), ["One", "Three", "Two"]);
  assert.deepEqual(sorted(words, "side-bar"), ["One", "Three", "Two"]);
  assert.deepEqual(sorted(words, "side bar"), ["Four", "One", "Three", "Two"]);
  assert.equal(titles(words, "side bar").at(-1), "Four");
});

test("the title comes first, then what else it's called, a heading and the text, and the newer of two as good", () => {
  const words = made([
    { key: 1, title: "Text, older", text: "the kettle", at: NOW - 9 * HOUR },
    { key: 2, title: "Text", text: "the kettle", at: NOW },
    { key: 3, title: "Heading", heads: "Kettle", text: "## Kettle", at: NOW - 20 * HOUR },
    { key: 4, title: "Folder", named: "kettle", at: NOW - 30 * HOUR },
    { key: 5, title: "Kettles", at: NOW - 40 * HOUR },
    { key: 6, title: "A kettle", at: NOW - 50 * HOUR },
  ]);
  assert.deepEqual(titles(words, "kettle"), ["A kettle", "Kettles", "Folder", "Heading", "Text", "Text, older"]);
  // The little words of a sentence don't pull a title down.
  assert.equal(
    titles(
      made([
        ["The oven", "for bread", 9],
        ["Bread", "the oven for it", 1],
      ]),
      "oven for",
    )[0],
    "The oven",
  );
});

test("words side by side come before the same words far apart", () => {
  const words = made([
    ["Apart", `raised ${"and so on ".repeat(20)} lanes`, 1],
    ["Together", "It has raised lanes", 50],
  ]);
  assert.deepEqual(titles(words, "raised lanes"), ["Together", "Apart"]);
});

test("a repeated phrase takes one place per distinct pair and is found at either end", () => {
  const words = made([["Page", `first/line ${"bread oven ".repeat(1000)}last/word`]]);
  assert.ok(words.all[0].sides.length <= 8, "repeated pairs are stored once");
  for (const phrase of ["first/line", "bread/oven", "oven/bread", "last/word"]) {
    assert.deepEqual(titles(words, phrase), ["Page"]);
    assert.equal(look(phrase, [words]).isWhole, true);
  }
  assert.equal(look("last/line", [words]).isWhole, false);
  assert.deepEqual(titles(words, "last/line"), ["Page"], "partial matches still show");
});

test("a number is found whole, and what hangs together stays together", () => {
  const words = made([
    ["Day", "Tested on 12/17"],
    ["Apart", "17 of 12"],
    ["Longer", "In 2026, port 12170"],
  ]);
  assert.deepEqual(titles(words, "12/17"), ["Day"]);
  assert.deepEqual(sorted(words, "12"), ["Apart", "Day"]);
  assert.deepEqual(titles(words, "121"), ["Longer"]);
});

test("with nothing that has every word, those with the most of them come, and it's said", () => {
  const words = made([
    ["Two of them", "the lake and the van"],
    ["One", "the van"],
    ["None", "the oven"],
  ]);
  const found = look("the van lake zebra", [words]);
  assert.equal(found.isWhole, false);
  assert.deepEqual(titles(words, "the van lake zebra"), ["Two of them"]);
  assert.equal(look("van lake", [words]).isWhole, true);
  assert.deepEqual(titles(words, "zebra"), []);
  // One place that has them all is enough for all of them.
  assert.deepEqual(
    look("van lake", [made([["Van", ""]]), words]).by.map((hits) => hits.length),
    [0, 1],
  );
});

test("Search, Docs and Activity can alternate without losing the lines each has already found", (t) => {
  const docs = made([
      ["Gate", "A lantern by the gate."],
      ["Tree", "A lantern by the tree."],
    ]),
    activity = made([
      ["Today", "A lantern was lit."],
      ["Yesterday", "A lantern was ordered."],
    ]),
    sources = [[docs, activity], [docs], [activity]],
    results = sources.map((from) => look("lantern", from));
  for (const found of results) {
    for (const hits of found.by) for (const { thing } of hits) lineOf(thing, found);
  }
  let now = 0;
  t.mock.method(Date, "now", () => (now += 10));
  for (const [i, from] of sources.entries()) {
    const found = look("lantern", from),
      draw = linesFor(() => assert.fail("a finished line was deferred again"));
    assert.deepEqual(
      found.by.map((hits) => hits.length),
      results[i].by.map((hits) => hits.length),
    );
    for (const hits of found.by) for (const { thing } of hits) assert.ok(lineSoon(thing, found, draw));
  }
  assert.equal(look("lantern", [activity, docs]).by[0].at(0).thing.title, "Today");
  activity.drop("Today");
  activity.drop("Yesterday");
  assert.deepEqual(
    look("lantern", [activity, docs]).by.map((hits) => hits.length),
    [0, 2],
  );
  assert.deepEqual(
    look("lantern", [docs, activity]).by.map((hits) => hits.length),
    [2, 0],
  );
  assert.deepEqual(titles(docs, "tree"), ["Tree"]);
});

test("typing in another list retires old results but keeps the one still on screen", () => {
  const docs = made([["A lantern"]]),
    find = (query) => look(query, [docs]),
    active = find("lantern"),
    old = find("a");
  for (const query of ["l", "la", "lan", "lant", "lante", "lanter"]) {
    find(query);
    assert.equal(find("lantern"), active);
  }
  assert.notEqual(find("a"), old);
});

test("a large index keeps rare words compact and still finds additions past the first 4096 items", () => {
  const words = new Words();
  for (let i = 0; i < 4100; i++)
    words.add({ key: String(i), title: `Page ${i}`, text: i % 4096 ? `Word${i}` : "lantern" });
  assert.ok(words.where.filter(Array.isArray).length < 100, "no separate growable array per rare word");
  assert.deepEqual(sorted(words, "lantern"), ["Page 0", "Page 4096"]);
  assert.deepEqual(titles(words, "Word4095"), ["Page 4095"]);
  words.drop("0");
  words.drop("4095");
  assert.deepEqual(titles(words, "lantern"), ["Page 4096"]);
  assert.equal(words.has("word4095"), false);
  words.add({ key: "new", title: "Porch", text: "lantern" });
  assert.deepEqual(sorted(words, "lantern"), ["Page 4096", "Porch"]);
});

test("what's changed is found as it is now, however often it changes, and what's gone isn't", () => {
  let seed = 11;
  const any = (n) => (seed = (seed * 48271) % 2147483647) % n,
    vocabulary =
      "oven oven's ovens bread van lake side bar sidebar theme themes picture raised lanes the of 12 17".split(" "),
    says = () => Array.from({ length: any(9) }, () => vocabulary[any(vocabulary.length)]).join(" "),
    words = new Words(),
    now = new Map();
  for (let i = 0; i < 400; i++) {
    const key = `k${any(12)}`;
    if (any(5) === 0) {
      words.drop(key);
      now.delete(key);
    } else {
      const thing = { key, title: says(), named: says(), heads: says(), text: says(), at: NOW - any(99) * HOUR };
      if (any(2)) thing.text = now.get(key)?.text ?? thing.text;
      words.add(thing);
      now.set(key, thing);
    }
    if (i % 20) continue;
    const fresh = new Words();
    for (const thing of now.values()) fresh.add(thing);
    const keys = (index, typed) =>
      look(typed, [index])
        .by[0].map(({ thing, place, each }) => `${thing.key} ${place} ${each}`)
        .sort();
    for (const typed of ["oven", "side bar", "sidebar", "themes", "picturre", "raised lane", "12/17", "van lake zebra"])
      assert.deepEqual(keys(words, typed), keys(fresh, typed), `${typed} after ${i}`);
  }
});

test("a heading that turns to plain text no longer counts as one", () => {
  const words = new Words();
  words.add({ key: "a", title: "A", heads: "Kettle", text: "Kettle" });
  const before = look("kettle", [words]).by[0].at(0).place;
  words.add({ key: "a", title: "A", heads: "", text: "Kettle " });
  assert.ok(look("kettle", [words]).by[0].at(0).place < before);
});

test("the found words are marked whole, in any form", () => {
  const words = made([["The sidebar's themes", "A side bar and a pictuer, theming it"]]),
    marked = (text, typed) => spotsIn(text, look(typed, [words])).map(([from, to]) => text.slice(from, to));
  assert.deepEqual(marked("The sidebar's themes", "theme"), ["themes"]);
  assert.deepEqual(marked("The sidebar's themes", "bar"), ["bar"]);
  assert.deepEqual(marked("A side bar and more", "sidebar"), ["side bar"]);
  assert.deepEqual(marked("The Sidebar", "the side bar"), ["Sidebar"]);
});

test("the line found reads as it shows, without Markdown's escapes", () => {
  const words = made([["Today", "41\\. Which date goes on an invoice\\?"]]),
    found = look("invoice", [words]);
  assert.equal(lineOf(found.by[0].at(0).thing, found).says, "41. Which date goes on an invoice?");
});

test("the line found is the one with the most of the words, in plain text, and never the title again", () => {
  const text = [
    "# Raised lanes",
    "Lanes are here.",
    "",
    "- The board has **raised [lanes](https://example.com/lanes)** now,",
    "  with a shadow.",
    "",
    "| Lane | Raised |",
  ].join("\n");
  const words = made([{ key: 1, title: "Raised lanes", text }]),
    line = (typed) => lineOf(look(typed, [words]).by[0].at(0).thing, look(typed, [words]));
  assert.deepEqual(
    [line("raised lanes").line, line("raised lanes").says],
    [4, "The board has raised lanes now, with a shadow."],
  );
  assert.equal(line("shadow").line, 5);
  assert.equal(line("https"), null, "an address doesn't show");
  const far = made([{ key: 1, title: "Far", text: `${"word ".repeat(90)}kettle on` }]),
    found = look("kettle", [far]);
  assert.match(lineOf(found.by[0].at(0).thing, found).says, /^…(?:word )+kettle on$/);
});

test("a draw that has looked for lines long enough leaves the rest to the next one, which is asked for once", () => {
  const words = new Words();
  for (const key of ["a", "b", "c"]) words.add({ key, title: key, text: `A lantern by door ${key}.` });
  const found = look("lanterns", [words]),
    things = found.by[0].map(({ thing }) => thing),
    clock = Date.now;
  let asked = 0,
    now = 0;
  Date.now = () => (now += 5);
  try {
    const all = (draw) => things.map((thing) => Boolean(lineSoon(thing, found, draw)));
    assert.deepEqual(all(linesFor(() => asked++)), [true, false, false]);
    assert.equal(asked, 1);
    assert.deepEqual(all(linesFor(() => asked++)), [true, true, false]);
    assert.deepEqual(all(linesFor(() => asked++)), [true, true, true]);
    assert.equal(asked, 2);
  } finally {
    Date.now = clock;
  }
});

test("two letters find the start of a folder's name, whatever was in the list before", () => {
  const words = new Words();
  words.add({ key: "a", title: "Sunday bread", named: "usage-page" });
  assert.equal(look("us", [words]).by[0].length, 1);
});

test("where only names are kept, three letters find the start of what's said of one too", () => {
  for (const [short, many] of [
    [false, 0],
    [true, 1],
  ]) {
    const words = new Words({ short });
    words.add({ key: "home", title: "Home", text: "dashboard start" });
    assert.equal(look("das", [words]).by[0].length, many);
  }
});

test("a word marked in the title isn't marked again in what stands beside it", () => {
  const words = made([["Which invoices fail to go", "export"]]),
    says = "invoice-export",
    found = look("invoice export", [words]);
  assert.deepEqual(
    newSpots(says, "Which invoices fail to go", found).map(([from, to]) => says.slice(from, to)),
    ["export"],
  );
});
