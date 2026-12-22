import test from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";

const { openMenu, shaded } = await loadMod("../shared/open-menu.js");
// Where the menu itself lands once Herdr has kept the overlay 8px inside the window's left and top.
function lands(at, zoom = 1) {
  host.reset({ settings: { zoom } });
  openMenu(at, { width: 200, height: 100 }, { tab: "tab" });
  const [, spec] = host.ran.find(([name]) => name === "openOverlay");
  host.state.props = spec.props;
  const el = shaded(div(), () => {});
  return [Math.max(8, spec.at.x) + style(el, "pl") * zoom, Math.max(8, spec.at.y) + style(el, "pt") * zoom];
}

test("a menu opens where it was asked to at any zoom, up to the window's own edge", () => {
  for (const zoom of [1, 1.25, 2]) for (const at of [{ x: 300, y: 200 }, { x: 12, y: 200 }, { x: 300, y: 9 }]) assert.deepEqual(lands(at, zoom), [at.x, at.y], `${at.x},${at.y} at ${zoom}`);
  assert.deepEqual(lands({ x: 2, y: 3 }), [8, 8], "no closer than Herdr lets anything be");
});

test("a menu taller than the window is as tall as fits, at any zoom, and any other keeps its height", () => {
  const opens = (tall, zoom) => {
    globalThis.window = { viewport_size: () => ({ width: 1000, height: tall }) };
    try { host.reset({ settings: { zoom } }); openMenu({ x: 300, y: 200 }, { width: 200, height: 600 }, { tab: "new" }); } finally { delete globalThis.window; }
    const [, spec] = host.ran.find(([name]) => name === "openOverlay");
    host.state.props = spec.props;
    return [spec.height, style(find(shaded(div().id("menu"), () => {}), "menu"), "max_h")];
  };
  assert.deepEqual(opens(1000, 1), [624, undefined]);
  assert.deepEqual(opens(516, 1), [500, 476]);
  assert.deepEqual(opens(1016, 2), [500, 476]);
});
