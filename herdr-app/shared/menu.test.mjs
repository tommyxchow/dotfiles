import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, kids, loadMod, text, theme } from "../test/fake-host.mjs";
const { Menu } = await loadMod("../shared/menu.js"),
  { Motion } = await loadMod("../shared/motion.js");

// How many of a row's own parts stand before its words, and after them.
const around = (el, id) => {
  const parts = kids(find(el, id)),
    at = parts.findIndex((part) => text(part).includes(id));
  return [at, parts.length - at - 1];
};

test("a menu keeps room for icons and checks only in the group that has them", () => {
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
  assert.deepEqual(around(el, "plain"), [1, 1], "one with no icon lines up with those beside it");
  for (const id of ["one", "two", "last"]) assert.deepEqual(around(el, id), [0, 0], id);
  assert.deepEqual(around(el, "back"), [1, 0]);
});
