import test from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style } from "../test/fake-host.mjs";

const { Menu } = await loadMod("../shared/menu.js");
const { dress } = await loadMod("../shared/look.js");
const { Motion } = await import("./motion.js");
const { theme } = await import("herdr");

test("a switch in a menu shows whether it's on, with the theme's own color for what sits on the accent", () => {
  const cx = { focus_handle: () => ({}) }, t = dress(new Motion().on(theme(), null));
  const list = new Menu("view", cx).list(t, [{ id: "wide", label: "Full width", on: true, action() {} }, { id: "wrap", label: "Wrap lines", on: false, action() {} }], 240);
  const knob = (id) => findAll(find(list, id), (el) => style(el, "size") === 12).map((el) => style(el, "bg"));
  assert.deepEqual([knob("wide"), knob("wrap")], [[t.accent_foreground], [t.muted]]);
});
