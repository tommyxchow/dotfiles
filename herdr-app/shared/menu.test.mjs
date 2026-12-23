import test from "node:test";
import assert from "node:assert/strict";
import { find, findAll, kids, loadMod, style } from "../test/fake-host.mjs";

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

test("a long menu's rows run on to its ends, and its first and last keep the room it has at its sides", () => {
  const cx = { focus_handle: () => ({}) }, t = dress(new Motion().on(theme(), null)), list = new Menu("m", cx).list(t, Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, label: `Row ${i}`, action() {} })), 240);
  const rows = kids(find(list, "m-rows")), outside = style(list, "py"), room = (row, edge) => style(row, edge) ?? 0;
  assert.deepEqual([outside + room(rows[0], "pt"), outside + room(rows.at(-1), "pb")], [style(list, "px"), style(list, "px")]);
  assert.ok(outside < style(list, "px"), "less than that is blank where a row is cut");
  assert.ok(rows.slice(1, -1).every((row) => !room(row, "pt") && !room(row, "pb")));
});

test("a menu hangs under its button, or stands on it where there's no room, with their edges lined up", () => {
  const waits = [], cx = { focus_handle: () => ({}), notify() {}, timer: { after: (_ms, then) => waits.push(then) } }, t = dress(new Motion().on(theme(), null));
  globalThis.window = { viewport_size: () => ({ width: 1000, height: 800 }) };
  try {
    const opens = (x, y, more) => {
      const menu = new Menu("m", cx), draw = () => menu.render(t, "Sort", [{ id: "a", label: "A", action() {} }], { width: 240, ...more });
      find(draw(), "m-button").handlers.on_mouse_down({ bounds: { x, y, width: 60, height: 28 } }, cx);
      menu.setOpen(true, cx); draw();
      findAll(draw(), (n) => Boolean(n.handlers?.on_size_change))[0]?.handlers.on_size_change({ width: 240, height: 98 }, cx);
      return [style(findAll(draw(), (n) => n.kind === "popover")[0], "anchor"), style(find(draw(), "m-list"), "top")];
    };
    assert.deepEqual([opens(40, 40), opens(40, 600), opens(40, 750), opens(900, 40), opens(900, 750)], [["top_left", -4], ["top_left", -4], ["bottom_left", 4], ["top_right", -4], ["bottom_right", 4]]);
    assert.deepEqual([opens(500, 40, { align: "right" }), opens(20, 40, { align: "right" })], [["top_right", -4], ["top_left", -4]]);
  } finally { delete globalThis.window; }
});
