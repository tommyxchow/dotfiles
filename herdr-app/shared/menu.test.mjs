import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, kids, loadMod, text, theme } from "../test/fake-host.mjs";
const { div } = await import("gpui-kit");
const { Menu } = await loadMod("../shared/menu.js"),
  { Motion } = await loadMod("../shared/motion.js");

// How many of a row's own parts stand before its words, and after them.
const around = (el, id) => {
  const parts = kids(find(el, id)),
    at = parts.findIndex((part) => text(part).includes(id));
  return [at, parts.length - at - 1];
};

test("a menu keeps room for icons only in the group that has them", () => {
  host.reset({});
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {} }, focus_handle: () => ({}) },
    menu = new Menu("m", cx),
    t = new Motion(cx).on(theme(), cx),
    action = () => {},
    icon = () => ({ id: "icon" });
  menu.setOpen(true, cx);
  const el = menu.list(
    t,
    [
      { id: "home", label: "home", lead: icon(), checked: true, action },
      { id: "plain", label: "plain", checked: false, action, line: true },
      { id: "one", label: "one", title: "Closed", action },
      { id: "two", label: "two", action, line: true },
      { id: "back", label: "back", lead: icon(), action },
      { id: "last", label: "last", title: "Another heading, with no line over it", action },
    ],
    300,
  );
  assert.deepEqual(around(el, "home"), [1, 1]);
  assert.deepEqual(around(el, "plain"), [1, 0], "one with no icon lines up with those beside it");
  for (const id of ["one", "two", "last"]) assert.deepEqual(around(el, id), [0, 0], id);
  assert.deepEqual(around(el, "back"), [1, 0]);
});

test("what's last on a menu's row ends at its right edge, with no room kept there for a check it doesn't show", () => {
  host.reset({});
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {} }, focus_handle: () => ({}) },
    menu = new Menu("m", cx),
    t = new Motion(cx).on(theme(), cx),
    action = () => {};
  menu.setOpen(true, cx);
  const el = menu.list(
      t,
      [
        { id: "tab", label: "tab", checked: true, count: "3", action },
        { id: "side", label: "side", checked: false, count: "12", action },
        { id: "read", label: "read", count: "12", action, line: true },
        { id: "sans", label: "sans", checked: true, stays: true, action },
        { id: "serif", label: "serif", checked: false, stays: true, action },
      ],
      300,
    ),
    last = (id) => text(kids(find(el, id)).at(-1));
  for (const id of ["side", "read"]) assert.equal(last(id), "12", id);
  assert.deepEqual(around(el, "tab"), [0, 2], "one with both has its count before the check");
  // The menu stays open as one of these is picked, so a name that's cut would be cut elsewhere under the pointer.
  assert.deepEqual(
    [around(el, "sans"), around(el, "serif")],
    [
      [0, 1],
      [0, 1],
    ],
  );
});

test("a menu that draws something of its own has that in its box, and leaves the arrow keys alone", () => {
  host.reset({});
  const cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {} }, focus_handle: () => ({}) },
    menu = new Menu("m", cx),
    t = new Motion(cx).on(theme(), cx),
    draws = () => div().id("month").child("December");
  menu.setOpen(true, cx);
  assert.equal(text(find(menu.render(t, "Pick a day", [], { width: 300, draws }), "month")), "December");
  menu.key({ key: "down" }, [], cx);
  assert.equal(menu.at, -1, "with no rows there's none to be on");
  menu.key({ key: "escape" }, [], cx);
  assert.equal(menu.open, false);
});
