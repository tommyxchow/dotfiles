import test from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";

const { SHADE, offersCopy, openMenu, shaded } = await loadMod("../shared/open-menu.js");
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
  assert.deepEqual(opens(1000, 1), [600 + 2 * SHADE, undefined]);
  assert.deepEqual(opens(516, 1), [500, 500 - 2 * SHADE]);
  assert.deepEqual(opens(1016, 2), [500, 500 - 2 * SHADE]);
});

test("a menu near the window's bottom or right opens up or to the left, off what was pressed, with its foot where it was asked for", () => {
  const opens = (at, more, zoom = 1) => {
    globalThis.window = { viewport_size: () => ({ width: 1000 * zoom, height: 800 * zoom }) };
    try { host.reset({ settings: { zoom } }); openMenu(at, { width: 200, height: 300 }, {}, "tc-menu", more); } finally { delete globalThis.window; }
    const [, { at: from, width, height, props }] = host.ran.find(([name]) => name === "openOverlay"), { left, top, right, bottom, up = false } = props.shade;
    assert.deepEqual([width - left - right, height - top - bottom], [200, 300]);
    assert.ok(from.x >= 8 && from.y >= 8 && from.x + width * zoom <= 1000 * zoom - 8 && from.y + height * zoom <= 800 * zoom - 8, "or Herdr would push it off its place");
    return [from.x / zoom + left, from.y / zoom + top, up];
  };
  assert.deepEqual(opens({ x: 300, y: 200 }), [300, 200, false]);
  assert.deepEqual(opens({ x: 300, y: 700 }), [300, 400, true]);
  assert.deepEqual(opens({ x: 950, y: 200 }), [750, 200, false]);
  assert.deepEqual(opens({ x: 1900, y: 1400 }, {}, 2), [750, 400, true]);
  const button = { x: 900, y: 750, width: 60, height: 28 };
  assert.deepEqual(opens(button, { gap: 4 }), [760, 446, true], "over a button, with their right edges lined up");
  assert.deepEqual(opens({ ...button, x: 300, y: 10 }, { gap: 4 }), [300, 42, false]);
  assert.deepEqual(opens({ x: 300, y: 480 }, { spot: true }), [300, 480, false]);
});

test("a menu fades in out of what was pressed, whichever side it opens on", async () => {
  const { Motion } = await import("./motion.js"), waits = [], cx = { notify() {}, spawn() {}, timer: { after: (_ms, then) => waits.push(then) } };
  for (const [up, from] of [[false, -4], [true, 4]]) {
    host.reset(); host.state.props = { shade: { up } };
    const motion = new Motion(), draw = () => { let el; motion.drawing(cx, () => { const t = motion.on({}, cx); el = find(shaded(div().id("menu"), () => {}, t), "menu"); return el; }); return [style(el, "opacity"), style(el, "top")]; };
    assert.deepEqual(draw(), [0, from]); waits.splice(0).forEach((then) => then(cx)); assert.deepEqual(draw(), [1, 0]);
  }
  assert.equal(style(find(shaded(div().id("menu"), () => {}), "menu"), "opacity"), undefined, "what holds it fades it");
});

test("a right click on what's only in a tooltip offers to copy it, and nothing under it hears the press", () => {
  host.reset(); let stopped = 0;
  div().map(offersCopy("Copy path", "a/b.js")).handlers["on_mouse_down right"]({ position: { x: 300, y: 200 } }, { stop_propagation: () => stopped++ });
  const [, { mod, props }] = host.ran.find(([name]) => name === "openOverlay");
  assert.deepEqual([stopped, mod, props.tab, props.target], [1, "tc-menu", "copy", { label: "Copy path", words: "a/b.js" }]);
});
