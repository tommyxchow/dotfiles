// Where two pictures stand when one lies over the other.
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMod } from "../test/fake-host.mjs";

const { layOver, pairRoom } = await loadMod("../shared/pairs.js");
const size = (width, height) => ({ width, height });
const shape = ({ width, height }) => width / height;

test("two of one shape both fill the larger one's room", () => {
  const { size: frame, boxes } = layOver([size(3840, 2160), size(1920, 1080)]);
  assert.deepEqual(frame, size(3840, 2160));
  for (const box of boxes) assert.deepEqual(box, { x: 0, y: 0, ...frame });
});

test("a render and an upright photo are as tall as each other, in the middle, and keep their shapes", () => {
  const sizes = [size(2560, 1440), size(1600, 2000)],
    { size: frame, boxes } = layOver(sizes);
  boxes.forEach((box, i) => {
    assert.ok(Math.abs(shape(box) - shape(sizes[i])) < 1e-9);
    assert.equal(box.height, frame.height);
    assert.ok(Math.abs(2 * box.x + box.width - frame.width) <= 1);
    assert.equal(box.x, Math.round(box.x), "a mark that's moved keeps its size");
  });
});

test("two drawings as wide as each other line up at the top, at one scale", () => {
  const { size: frame, boxes } = layOver([size(2240, 402), size(2240, 602)]);
  assert.deepEqual(frame, size(2240, 602));
  assert.deepEqual(boxes, [
    { x: 0, y: 0, width: 2240, height: 402 },
    { x: 0, y: 0, width: 2240, height: 602 },
  ]);
});

test("the room holds while one or both are still read", () => {
  assert.equal(layOver([undefined, undefined]).size, null);
  assert.deepEqual(layOver([undefined, size(100, 50)]).size, size(100, 50));
  const across = { column: 700, left: 40, height: 1000 };
  assert.ok(pairRoom([undefined, undefined], across).high > 0);
});
