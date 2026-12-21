import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, style, findAll, text, theme } from "../../test/fake-host.mjs";

const { rowText } = await loadMod("tc-changes/row-text.js");

const row = (kind, change, ...tokens) => ({ kind, change, text: tokens.map(([text]) => text).join(""), tokens: tokens.map(([text, kind]) => ({ text, kind })) });
// Each marked piece of a drawn line as its text, with ( where its start is round and ) where its end is.
const marked = (line) => findAll(line, (node) => style(node, "bg")).map((node) => `${style(node, "rounded_l") ? "(" : ""}${text(node)}${style(node, "rounded_r") ? ")" : ""}`);

test("a mark over several colors is round only at its two ends", () => {
  const t = theme(), line = row("+", [4, 13], ["let ", "keyword"], ["a = ", "plain"], ["'one'", "string"], [";", "plain"]);

  assert.deepEqual(marked(rowText(line, t, 18)), ["(a = ", "'one')"]);
  assert.deepEqual(marked(rowText(line, t, 18, { breaks: [8] })), ["(a =)", "('one')"], "a wrapped mark ends with each of its lines");
});

test("a find match keeps its own ends inside a changed stretch, and stays whole across its edge", () => {
  const t = theme(), line = row("+", [4, 13], ["let ", "keyword"], ["a = ", "plain"], ["'one'", "string"], [";", "plain"]);
  const find = (from, to) => marked(rowText(line, t, 18, { marks: [{ from, to, current: false }] }));

  assert.deepEqual(find(4, 5), ["(a)", "( = ", "'one')"]);
  assert.deepEqual(find(12, 14), ["(a = ", "'one)", "('", ";)"]);
});

test("a comment is one gray stronger on a tinted line, where the dim one is hard to read", () => {
  const t = theme(), color = (kind) => style(findAll(rowText(row(kind, null, ["a; ", "plain"], ["// b", "comment"]), t, 18), (node) => text(node) === "// b")[0], "text_color");

  assert.deepEqual([color(" "), color("+"), color("-")], [t.dim, t.muted, t.muted]);
});

test("a changed word is in the plain text color, since no syntax color reads on its mark", () => {
  const t = theme(), color = (change) => style(findAll(rowText(row("+", change, ["a = ", "plain"], ["null", "constant"]), t, 18), (node) => text(node) === "null")[0], "text_color");

  assert.deepEqual([color([4, 8]), color(null)], [t.foreground, t.ansi6]);
});
