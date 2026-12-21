import { test } from "node:test";
import assert from "node:assert/strict";
import { find, grouped } from "./find.js";

const item = (kind, title, more = "") => ({ id: `${kind}:${title}`, kind, title, more });
const command = (title, more) => item("command", title, more), doc = (title, more) => item("doc", title, more);
const names = (items, query, recent) => find(items, query, recent).map((found) => found.item.title);

const commands = [command("New terminal"), command("New tab"), command("Next tab"), command("Split right", "Panes pane.split"), command("Herdr's own command list"), command("Settings", "preferences options")];

test("a word at the start of a name beats one inside it, and either beats a word that's only said of it", () => {
  assert.deepEqual(names([command("Close pane", "tab"), command("Stable release"), command("New tab"), command("Tab colors")], "tab"), ["Tab colors", "New tab", "Stable release", "Close pane"]);
});

test("every word typed has to be there, in any order", () => {
  assert.deepEqual(names(commands, "tab new"), ["New tab"]);
  assert.deepEqual(names(commands, "right pane"), ["Split right"]);
  assert.deepEqual(names(commands, "  NEW  "), ["New tab", "New terminal"]);
  assert.deepEqual(names(commands, "   "), []);
});

test("the first letters of a command's words find it, but not a doc's", () => {
  assert.deepEqual(names([...commands, doc("Notes on tabs")], "nt").sort(), ["New tab", "New terminal", "Next tab"]);
  assert.deepEqual(names(commands, "splr"), ["Split right"]);
});

test("scattered letters find something only when nothing else is found, in names before in the rest", () => {
  assert.deepEqual(names([...commands, doc("Docs reader")], "docs"), ["Docs reader"]);
  assert.deepEqual(names([...commands, doc("Notes on the web")], "nwtb"), ["New tab"]);
  assert.deepEqual(names(commands, "prfrncs"), ["Settings"]);
  assert.deepEqual(names(commands, "zqx"), []);
});

test("docs that match as well stay newest first, whatever their length", () => {
  assert.deepEqual(names([doc("The docs homepage"), doc("Docs list")], "docs"), ["The docs homepage", "Docs list"]);
});

test("a command comes before a doc that matches as well, and after one that matches better", () => {
  assert.deepEqual(names([doc("Notes"), command("Next layout, the one after this")], "n"), ["Next layout, the one after this", "Notes"]);
  assert.deepEqual(names([doc("My window"), command("Close the window")], "window"), ["Close the window", "My window"]);
  assert.deepEqual(names([command("Rename pane"), doc("Name ideas")], "name"), ["Name ideas", "Rename pane"]);
});

test("one letter doesn't find what only the unseen words have", () => {
  assert.deepEqual(names([command("Settings", "options")], "o"), ["Settings"], "with nothing else found, letters can be anywhere");
  assert.deepEqual(names([command("Settings", "options"), command("Open")], "o"), ["Open"]);
});

test("one or two letters inside a word find no doc", () => {
  assert.deepEqual(names([doc("Which invoices fail")], "oi"), []);
  assert.deepEqual(names([doc("Which invoices fail")], "oic"), ["Which invoices fail"]);
});

test("something picked lately wins over one as good, and not over a better one", () => {
  assert.deepEqual(names(commands, "new", ["command:New terminal"]), ["New terminal", "New tab"]);
  assert.deepEqual(names([command("Tab colors"), command("New tab")], "tab", ["command:New tab"]), ["Tab colors", "New tab"]);
});

test("the group with the best match comes first, and each shows its most", () => {
  const found = find([command("Reset layout"), doc("New look 1"), doc("New look 2"), doc("New look 3"), command("Renew the license")], "new");
  const groups = grouped(found, (one) => one.kind, ["doc", "command"], { doc: 2 });
  assert.deepEqual(groups.map(({ name, items, all }) => [name, items.length, all]), [["doc", 2, 3], ["command", 1, 1]]);
  assert.deepEqual(grouped(find([doc("A new look"), command("New tab")], "new"), (one) => one.kind, ["doc", "command"], {}).map((group) => group.name), ["command", "doc"]);
});
