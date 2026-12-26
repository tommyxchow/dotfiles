// Tests for sidebar-grip.js: the part of the gap beside the sidebar that Herdr doesn't drag from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style } from "../test/fake-host.mjs";
const { sidebarGrip } = await loadMod("../shared/sidebar-grip.js");
const { HERDRS_REACH } = await loadMod("../shared/edges.js");
const { GAP_PX } = await loadMod("../shared/gaps.js");

const cx = { notify() {} },
  move = (el, x, pressed_button = "left") =>
    el.handlers.on_window_mouse_move({ position: { x, y: 500 }, pressed_button }, cx),
  widths = () =>
    host.ran.filter(([name, { id }]) => name === "layout.resize" && id === "sidebar").map(([, { px }]) => px);

test("it and Herdr's own grip have the whole gap between them, and a drag from it makes the sidebar as much wider", () => {
  host.reset({ settings: { zoom: 1.25 }, layout: { children: [{ id: "sidebar", size: { px: 400 } }] } });
  const at = sidebarGrip(400, 0, true);
  assert.equal(style(at, "w") + HERDRS_REACH, GAP_PX);
  assert.equal(at.handlers.on_window_mouse_move, undefined, "nothing hears the pointer until it's held");
  at.handlers["on_mouse_down left"]({ position: { x: 492, y: 500 } }, cx);
  move(sidebarGrip(400, 0, true), 542);
  move(sidebarGrip(440, 0, true), 542);
  assert.deepEqual(widths(), [440], "50px of a window at 125%, once");
  move(sidebarGrip(440, 0, true), 0);
  move(sidebarGrip(48, 0, false), 517);
  assert.deepEqual(widths(), [440, 48, 420], "folded on the way, it goes on");
  sidebarGrip(420, 0, true).handlers["on_window_mouse_up left"]({}, cx);
  assert.equal(sidebarGrip(48, 0, false), null);
});
