import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";
import { Words } from "../../shared/words.js";

const { find } = await loadMod("tc-search/find.js");

const item = (kind, title, more = "") => ({ id: `${kind}:${title}`, kind, title, more });
const command = (title, more) => item("command", title, more),
  doc = (title, more) => item("doc", title, more);
const wordsOf = (items) => {
  const words = new Words();
  for (const { id, title, more } of items) words.add({ key: id, title, text: more });
  return words;
};
const all = (items, query, recent) => {
  const docs = items.filter(({ kind }) => kind === "doc"),
    named = items.filter((one) => !docs.includes(one));
  return find(query, {
    items: named,
    names: wordsOf(named),
    texts: [{ words: wordsOf(docs), items: new Map(docs.map((one) => [one.id, one])) }],
    recent,
  });
};
const names = (...asked) =>
  all(...asked)
    .lists.flatMap((its) => (Array.isArray(its) ? its : its.take(Infinity)))
    .sort((a, b) => b.score - a.score)
    .map((found) => found.item.title);

const commands = [
  command("New terminal"),
  command("New tab"),
  command("Next tab"),
  command("Split right", "Panes pane.split"),
  command("Herdr's own command list"),
  command("Settings", "preferences options"),
];

test("a word at the start of a name beats one inside it, and either beats a word that's only said of it", () => {
  assert.deepEqual(
    names([command("Close pane", "tab"), command("Stable release"), command("New tab"), command("Tab colors")], "tab"),
    ["Tab colors", "New tab", "Stable release", "Close pane"],
  );
});

test("every word typed has to be there, in any order", () => {
  assert.deepEqual(names(commands, "tab new"), ["New tab"]);
  assert.deepEqual(names(commands, "right pane"), ["Split right"]);
  assert.deepEqual(names(commands, "  NEW  "), ["New tab", "New terminal"]);
  assert.deepEqual(names(commands, "   "), []);
});

test("scattered letters find something only when nothing else is found, in names before in the rest", () => {
  assert.deepEqual(names([...commands, doc("Docs reader")], "docs"), ["Docs reader"]);
  assert.deepEqual(names([...commands, doc("Notes on the web")], "nwtb"), ["New tab"]);
  assert.deepEqual(names(commands, "prfrncs"), ["Settings"]);
  assert.deepEqual(names(commands, "zqx"), []);
});

test("something picked lately wins over one as good, and not over a better one", () => {
  assert.deepEqual(names(commands, "new", ["command:New terminal"]), ["New terminal", "New tab"]);
  assert.deepEqual(names([command("Tab colors"), command("New tab")], "tab", ["command:New tab"]), [
    "Tab colors",
    "New tab",
  ]);
});

test("the letters that found a name are marked, and some of the words count only where nothing has them all", () => {
  const marked = (query) => {
    const [{ item, spots }] = all(commands, query).lists[0];
    return spots.map(([from, to]) => item.title.slice(from, to));
  };
  assert.deepEqual(marked("nt"), ["N", "t"]);
  assert.deepEqual(marked("splr"), ["Spl", "r"]);
  const some = [command("Split right"), doc("Right side"), doc("Left")];
  assert.deepEqual(
    [all(some, "right zebra").isWhole, names(some, "right zebra")],
    [false, ["Split right", "Right side"]],
  );
  assert.deepEqual([all(some, "right").isWhole, names(some, "split zebra")], [true, ["Split right"]]);
});
