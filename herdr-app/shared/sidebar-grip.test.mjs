// Tests for sidebar-grip.js: the part of the gap beside the sidebar that Herdr doesn't drag from.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style } from "../test/fake-host.mjs";
const { sidebarGrip } = await loadMod("../shared/sidebar-grip.js");
const { HERDRS_REACH } = await loadMod("../shared/edges.js");
const { FRAME } = await loadMod("../shared/folded.js");

const cx = { notify() {} },
  move = (el, x, pressed_button = "left") =>
    el.handlers.on_window_mouse_move({ position: { x, y: 500 }, pressed_button }, cx),
  widths = () =>
    host.ran.filter(([name, { id }]) => name === "layout.resize" && id === "sidebar").map(([, { px }]) => px);

test("it and Herdr's own grip have the whole gap between them, and a drag from it makes the sidebar as much wider", () => {
  host.reset({ settings: { zoom: 1.25 }, layout: { children: [{ id: "sidebar", size: { px: 400 } }] } });
  const at = sidebarGrip(400, 0, true);
  assert.equal(style(at, "w") + HERDRS_REACH, FRAME);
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

test("repeated drags past the widest edge stop there and follow the first pixel back", () => {
  const sidebar = { id: "sidebar", size: { px: 400 }, max: 480 };
  host.reset({ layout: { children: [sidebar] } });
  const grip = () => sidebarGrip(sidebar.size.px, 0, true);
  for (const x of [394, 474, 474, 474]) {
    grip().handlers["on_mouse_down left"]({ position: { x } }, cx);
    for (const to of [650, 800]) {
      move(grip(), to);
      // Herdr remembers the request even when the column stops at its maximum.
      sidebar.size.px = widths().at(-1) ?? sidebar.size.px;
    }
    grip().handlers["on_window_mouse_up left"]({}, cx);
  }
  grip().handlers["on_mouse_down left"]({ position: { x: 474 } }, cx);
  for (const x of [700, 474, 473]) move(grip(), x);
  grip().handlers["on_window_mouse_up left"]({}, cx);
  assert.deepEqual(widths(), [480, 479]);
});

test("a deliberate drag in a narrow window stops at the visible edge", (t) => {
  const was = globalThis.window.viewport_size;
  t.after(() => (globalThis.window.viewport_size = was));
  globalThis.window.viewport_size = () => ({ width: 630, height: 900 });
  host.reset({ sidebarWidth: 400, settings: { zoom: 1.5 } });
  const grip = () => sidebarGrip(400, 0, true);
  grip().handlers["on_mouse_down left"]({ position: { x: 591 } }, cx);
  for (const x of [640, 680, 618]) move(grip(), x);
  grip().handlers["on_window_mouse_up left"]({}, cx);
  assert.deepEqual(widths(), [420, 418]);
});
