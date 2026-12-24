import { test } from "node:test";
import assert from "node:assert/strict";
import { tcLayout } from "./make-layout.mjs";
import { main } from "./test/herdr-layout.mjs";

const at = (layout, ...path) => path.reduce((node, i) => node.children[i], layout);

test("the sidebar's top and its lists move to tc-side, the lists as one block, and so does its foot", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 0, 0).content, { mod: "tc-side", props: { part: "top" } });
  assert.deepEqual(
    [at(tc, 0, 2).content, at(tc, 0, 2).children, at(tc, 0, 2).divider],
    [{ mod: "tc-side", props: { part: "lists" } }, undefined, undefined],
  );
  assert.deepEqual(at(tc, 0, 3).content, { mod: "tc-side", props: { part: "foot" } });
});

test("the sidebar's first line, over its lists, is at the top edge of the pane beside it, however tall Herdr's rows are", () => {
  for (const [side, tabs] of [
    [46, 46],
    [46, 40],
  ]) {
    const from = main();
    at(from, 0, 0).size = { px: side };
    at(from, 1, 0).size = { px: tabs };
    const tc = tcLayout(from, "0.1.20"),
      over = at(tc, 0).children.slice(0, 2);
    assert.deepEqual(
      over.map((part) => part.id),
      ["sidebar-top", "pages"],
    );
    assert.equal(over[0].size.px + over[1].size.px, at(tc, 1, 0).size.px);
  }
});

test("the strip over each terminal is ours, the line around the one you're in is gray, and the rest of what shows a tab stays", () => {
  const from = main();
  at(from, 1, 1).content = {
    kind: "workspace",
    pane: { gap: 1, focus: { width: 1, color: "accent" }, header: { size: 30, content: { mod: "sheet-pane" } } },
  };
  assert.deepEqual(at(tcLayout(from, "0.1.20"), 1, 1).content, {
    kind: "workspace",
    pane: {
      gap: 1,
      focus: { width: 1, color: "input" },
      lone: false,
      header: { size: 30, content: { mod: "tc-pane" } },
    },
  });
});

test("a session alone in its tab has only the tab over it, though Herdr's own layout has a strip there too", () => {
  const from = main();
  at(from, 1, 1).content = { kind: "workspace", pane: { lone: true, header: { content: { mod: "sheet-pane" } } } };
  assert.equal(at(tcLayout(from, "0.1.20"), 1, 1).content.pane.lone, false);
});

test("a right-click in a terminal opens our menu", () => {
  assert.equal(tcLayout(main(), "0.1.20").terminal_menu, "tc-menu");
  assert.equal(tcLayout(main(), "0.1.20").toast, "tc-notice");
});

test("a doc's path clicked in a terminal goes to tc-docs first, then to whatever main listed", () => {
  assert.deepEqual(tcLayout(main(), "0.1.20").link_handlers, ["tc-docs"]);
  assert.deepEqual(tcLayout({ ...main(), link_handlers: ["viewer"] }, "0.1.20").link_handlers, ["tc-docs", "viewer"]);
});

test("everything else is main's own, so saved sizes keep applying, but of its Look choices only Pane gaps is left", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.equal(tc.id, "root");
  assert.equal(at(tc, 0).size, 268);
  assert.deepEqual(tc.options, { pane_gaps: { kind: "choice", default: "off" } });
  assert.deepEqual({ ...at(tc, 1, 1).content, pane: null }, { kind: "workspace", pane: null });
  assert.deepEqual(tc.cloned_from, { name: "main", version: "0.1.20" });
});

test("what you pick under Settings > Look shows, since the layout sets none of it but the interface font and the themes", () => {
  const tc = tcLayout(main(), "0.1.20"),
    look =
      "font font_size font_weight font_weight_bold font_ligatures terminal_line_height terminal_cell_width terminal_scroll_speed minimum_contrast appearance colors";
  assert.deepEqual(
    look.split(" ").filter((key) => key in tc),
    [],
  );
});

test("a part Herdr renamed stops the build and says which panel lost its place", () => {
  const renamed = (from, to) => JSON.parse(JSON.stringify(main()).replaceAll(`"${from}"`, `"${to}"`));
  for (const [from, to, lost] of [
    ["sidebar-top", "sidebar-head", /tc-side \(sidebar-top\), tc-docs \(pages\)\./],
    ["sheet-side", "sheet-bar", /tc-side \(sidebar-top\)/],
    ["sidebar-lists", "lists", /: tc-side \(sidebar-lists\)\./],
    ["foot", "bottom", /: tc-side \(sidebar-footer\)\./],
    ["sheet-tabs", "sheet-strip", /: tc-tabs\./],
    ["changes", "review", /: tc-changes\./],
  ])
    assert.throws(() => tcLayout(renamed(from, to), "9.9.9"), lost, from);
});
