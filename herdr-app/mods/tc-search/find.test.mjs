import { test } from "node:test";
import assert from "node:assert/strict";
import { find } from "./find.js";

const item = (kind, title, more = "") => ({ id: `${kind}:${title}`, kind, title, more });
const command = (title, more) => item("command", title, more),
  doc = (title, more) => item("doc", title, more);
const names = (items, query, recent) => find(items, query, recent).map((found) => found.item.title);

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
