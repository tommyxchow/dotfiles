import test from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { SessionPicker, PICKER_FLOOR } = await loadMod("../shared/sessions.js");
const cx = { timer: { every() {}, after() {} }, notify() {}, focus_handle: () => ({ focus() {}, is_focused: () => false }) };
const session = (label, status = "idle") => ({ address: "t1", label, root: "C:/repos/shop", status, app: { icon: "claude.svg", tint: false } });

test("the session button drops the harness's icon before it cuts a name, and keeps it where there's room", () => {
  const icon = (label, room, pinned = null) => {
    const drawn = new SessionPicker(cx).render(theme(), [session(label)], pinned, { target: "t1", folder: "C:/repos/shop" }, { room, onPin() {} });
    return findAll(drawn, (n) => n.arg === "claude.svg").length > 0;
  };

  assert.equal(icon("nav-flicker", undefined), true);
  assert.equal(icon("nav-flicker", PICKER_FLOOR), false);
  assert.equal(icon("hq", PICKER_FLOOR), true, "a short name leaves room for it");
  assert.equal(icon("customer-email-verification-run", undefined), true, "a name cut anyway keeps it at full size");
});

test("the session button has the mark the agents list has, and none for one at rest", () => {
  const marks = (status) => findAll(new SessionPicker(cx).render(theme(), [session("nav", status)], null, { target: "t1", folder: "C:/repos/shop" }, { onPin() {} }), (n) => /spinner|check\.svg/.test(n.arg ?? "") || n.calls?.some(([name]) => name === "border")).map((n) => n.arg ?? "ring");
  assert.deepEqual(["working", "done", "idle"].map(marks), [["mods/workspace-chrome/spinner.svg"], ["mods/tc-docs/check.svg"], []]);
});

test("the working mark stands still there, since a turning one lays the whole panel out at each step", () => {
  const menu = new SessionPicker(cx); menu.menu.open = true;
  const marks = findAll(menu.render(theme(), [session("nav", "working")], null, { target: "t1", folder: "C:/repos/shop" }, { onPin() {} }), (n) => /spinner/.test(n.arg ?? ""));
  assert.equal(marks.length, 2, "in the button and in its menu");
  assert.deepEqual(marks.filter((n) => n.calls.some(([call]) => call === "spin")), []);
});
