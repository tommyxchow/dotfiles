import test from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod } from "../test/fake-host.mjs";

const { Placing, along, placed, sideOf } = await loadMod("../shared/place.js");
const { div } = await import("gpui-kit");
const room = { left: 8, top: 8, right: 992, bottom: 792 }, row = (x, y) => ({ x, y, width: 100, height: 30 });

test("the side that's asked for, or the other one only where it doesn't fit and the other has more room", () => {
  assert.equal(sideOf("above", 100, { above: 100, below: 500 }), "above", "it just fits");
  assert.equal(sideOf("above", 101, { above: 100, below: 500 }), "below");
  assert.equal(sideOf("above", 900, { above: 100, below: 99 }), "above", "it fits on neither, and this one hides less");
  assert.equal(sideOf("above", 900, { above: 100, below: 100 }), "above");
});

test("one over, under or beside a row in each corner of the window", () => {
  const at = (x, y, side, more) => { const { side: s, end } = placed(row(x, y), { width: 300, height: 200 }, side, { gap: 4, room, ...more }); return `${s}${end ? " end" : ""}`; };
  assert.deepEqual([at(400, 400, "above"), at(400, 400, "below"), at(400, 400, "right")], ["above", "below", "right"]);
  assert.deepEqual([at(400, 20, "above"), at(400, 760, "below"), at(880, 400, "right")], ["below", "above", "left"]);
  assert.deepEqual([at(880, 400, "above"), at(880, 760, "below"), at(400, 700, "right"), at(880, 700, "right")], ["above end", "above end", "right end", "left end"]);
  assert.deepEqual([at(400, 400, "above", { end: true }), at(20, 400, "above", { end: true })], ["above end", "above"], "asked to end with the row, it does unless that runs off the left");
  assert.equal(at(400, 212, "above"), "above", "the gap counts"); assert.equal(at(400, 211, "above"), "below");
});

test("a tooltip stands over the middle of its control, and slides in only as far as the boxes around that have it", () => {
  const button = (x) => ({ x, y: 400, width: 28, height: 28 }), bar = { left: 104, right: 396 }, page = { left: 8, right: 992 };
  const at = (x, width, rooms = [bar, page], ...more) => { const { hold, x: to } = along(button(x), width, rooms, ...more); return [hold, to]; };
  assert.deepEqual(at(236, 100), ["center", 250], "in the middle of the bar");
  assert.deepEqual(at(104, 100), ["left", 104], "the first one starts where the bar's buttons do");
  assert.deepEqual(at(368, 100), ["right", 396], "and the last one ends where they do");
  assert.deepEqual([at(140, 100), at(139, 100)], [["center", 154], ["left", 104]], "it only just fits, and it only just doesn't");
  assert.deepEqual([at(332, 100), at(333, 100)], [["center", 346], ["right", 396]]);
  assert.deepEqual(at(368, 100, [page]), ["center", 382], "with no bar there's room for it");
  assert.deepEqual(at(960, 100, [{ left: 958, right: 990 }, page]), ["right", 992], "over the middle of a box too small for it, which the window then moves");
  assert.deepEqual([at(104, 320), at(368, 320)], [["left", 104], ["right", 396]], "one wider than the bar is held at the end it's nearer");
  assert.deepEqual([at(200, 100, [page], true), at(950, 100, [page], true)], [["left", 200], ["right", 992]], "a line of words has it start where they do");
});

test("one that's measured as it's drawn stays out of sight only until that says where it goes, and then stays put", () => {
  const place = new Placing(), low = row(400, 500), redraws = [], cx = {};
  const at = () => { const { side, sure } = place.at("a", low, 300, 480, "below"); return [side, sure]; };
  globalThis.window = { viewport_size: () => ({ width: 1000, height: 800 }) };
  try {
    assert.deepEqual(at(), ["above", false], "as tall as they get it wouldn't fit under");
    const says = (height) => findAll(place.measures("a", () => false, (cx) => redraws.push(cx))(div()), (n) => Boolean(n.handlers?.on_size_change))[0].handlers.on_size_change({ width: 300, height }, cx);
    says(198); assert.equal(redraws.length, 1);
    assert.deepEqual(at(), ["below", true], "but at its own height it does");
    says(398); assert.deepEqual([at(), redraws.length], [["below", true], 1], "it grew while it was read");
    place.clear(); assert.deepEqual(at(), ["above", true], "the next time it opens at what it was");
    place.clear(); place.talls.clear(); at(); assert.equal(place.settle(), true); assert.equal(at()[1], true, "a size that never comes doesn't hide it for good");
    place.clear(); assert.deepEqual(place.at("a", row(400, 100), 300, 480, "below").sure, true, "with room for the tallest there's nothing to measure");
  } finally { delete globalThis.window; }
});
