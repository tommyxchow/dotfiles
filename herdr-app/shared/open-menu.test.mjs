import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { SHADE, openMenu } = await loadMod("../shared/open-menu.js"),
  { openDialog } = await loadMod("../shared/dialog.js"),
  { EDGE } = await loadMod("../shared/place.js");
const SIZE = { width: 200, height: 150 };

const opened = (width, height, open) => {
  const had = globalThis.window;
  globalThis.window = { viewport_size: () => ({ width, height }) };
  host.ran.length = 0;
  try {
    open();
  } finally {
    globalThis.window = had;
  }
  return host.ran.find(([name]) => name === "openOverlay")[1];
};

test("a menu has room round it for all of its shadow, and it opens where it was asked for", () => {
  const spec = opened(1600, 1000, () => openMenu({ x: 600, y: 400 }, SIZE, {}));
  assert.deepEqual(spec.props.shade, SHADE);
  assert.deepEqual([spec.at.x + SHADE.left, spec.at.y + SHADE.top], [600, 400]);
  assert.deepEqual([spec.width, spec.height], [200 + SHADE.left + SHADE.right, 150 + SHADE.top + SHADE.bottom]);
});

test("beside the window's edge the room ends there, and the menu stays where it was asked for", () => {
  const { at, width, height, props } = opened(1600, 1000, () => openMenu({ x: 1590, y: 20 }, SIZE, {}));
  assert.deepEqual([props.shade.right, props.shade.top], [2, 20 - EDGE]);
  assert.equal(at.x + props.shade.left + SIZE.width, 1590);
  assert.ok(at.x + width <= 1600 - EDGE && at.y >= EDGE && at.y + height <= 1000 - EDGE);
});

test("a box in the middle has it on every side, and gives it up in a window too small for both", () => {
  const { width } = opened(1600, 1000, () => openDialog({ title: "Rename" }));
  assert.ok(width >= 400 + 2 * SHADE.left);
  assert.ok(opened(430, 300, () => openDialog({ title: "Rename" })).width <= 430 - 2 * EDGE);
});
