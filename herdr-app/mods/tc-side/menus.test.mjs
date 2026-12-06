import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, style, text, theme } from "../../test/fake-host.mjs";

const cx = { focus_handle: () => ({ focus() {} }), spawn() {}, notify() {}, stop_propagation() {} };

test("the sort menu shows each order with the glyph the sort button uses, and checks the current one", async () => {
  host.reset({ shared: { "agents.sort": "grouped" } });
  const { SidebarMenu } = await loadMod("tc-side/menus.js");
  const menu = new SidebarMenu({ menu: "sort", overlay: "o1" }, cx).render(theme());

  const priority = find(menu, "menu-item-0");
  const grouped = find(menu, "menu-item-1");
  const glyphs = (row) => findAll(row, (n) => n.kind === "svg").map((n) => n.arg);

  assert.equal(text(menu).startsWith("Sort agents"), true, "the menu names itself, as Herdr's does");
  assert.equal(text(priority), "Priority");
  assert.deepEqual(glyphs(priority), ["mods/tc-side/arrow-down-wide-narrow.svg"], "the button's sort arrow, and no check");
  assert.equal(text(grouped), "Grouped by space");
  assert.deepEqual(glyphs(grouped), ["mods/workspace-chrome/layers.svg", "mods/workspace-chrome/check.svg"]);
  assert.equal(style(grouped, "bg"), "#selected", "the arrow keys start from the current order");
  assert.equal(style(priority, "bg"), undefined);
});

test("choosing an order in the sort menu applies it", async () => {
  host.reset({ shared: { "agents.sort": "grouped" } });
  const { SidebarMenu } = await loadMod("tc-side/menus.js");
  const menu = new SidebarMenu({ menu: "sort", overlay: "o1" }, cx).render(theme());

  find(menu, "menu-item-0").handlers.on_click({}, cx);

  assert.equal(host.state.shared["agents.sort"], "priority");
});
