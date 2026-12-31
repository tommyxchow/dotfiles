// Tests for hills-ground.js. Run: node --test herdr-app/mods/tc-side/hills-ground.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { NUMBERS, ROWS, groundOf } = await loadMod("tc-side/hills-ground.js"),
  { CELL, sceneOf } = await loadMod("tc-side/hills-scene.js"),
  { FOOT_IN, FOOT_OPEN, FOOT_TOP, ROUND } = await import("../../shared/folded.js"),
  { contrast } = await loadMod("../shared/look.js"),
  { RING } = await loadMod("tc-side/meters.js");
const cellsOf = (shapes) =>
  shapes.flatMap(({ runs }) =>
    runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => ({ x: x + i, y }))),
  );
const SEASONS = [0, 3, 6, 9].map((month) => new Date(2027, month, 12, 13).getTime());

test("nothing is painted behind a number or a ring, at any width and in any season", () => {
  const middle = (FOOT_IN + (FOOT_OPEN - FOOT_TOP)) / 2;
  assert.ok(
    NUMBERS[0] * CELL <= middle - RING / 2 && NUMBERS[1] * CELL >= middle + RING / 2,
    "their rows have all of a ring",
  );
  for (const now of SEASONS)
    for (const wide of [240, 301, 440, 576])
      for (const gap of [null, [40, 130]]) {
        const its = cellsOf(groundOf({ color: "#86a34e", wide, now, free: true, gap }));
        assert.ok(its.length > 40);
        for (const { x, y } of its) {
          assert.ok(y >= 0 && y < ROWS && x >= 0 && (x + 1) * CELL <= wide, `${x} ${y} is on the strip`);
          if (y >= NUMBERS[0] && y < NUMBERS[1])
            assert.ok(gap && x * CELL >= gap[0] && (x + 1) * CELL <= gap[1], `${x} ${y} is behind a number`);
        }
      }
});

test("nothing painted sticks out of the sidebar's round corners", () => {
  for (const wide of [240, 301, 440])
    for (const { x, y } of cellsOf(groundOf({ color: "#86a34e", wide, now: SEASONS[1], free: true, gap: null })))
      for (const [across, up] of [
        [x * CELL, y * CELL],
        [wide - (x + 1) * CELL, y * CELL],
      ])
        if (across < ROUND && up < ROUND)
          assert.ok(Math.hypot(ROUND - across, ROUND - up) <= ROUND + 0.01, `${x} ${y} at ${wide}`);
});

test("each color on it is near the ground's own, so it's one meadow, and it has flowers only when the hills do", () => {
  for (const now of SEASONS)
    for (const hour of [0, 7, 13, 18])
      for (const dark of [true, false]) {
        const at = new Date(new Date(now).setHours(hour)).getTime(),
          color = sceneOf({ wide: 116, now: at, dark }).foot,
          shapes = groundOf({ color, wide: 440, now: at, free: true, gap: [40, 130] }),
          grass = shapes.filter(({ is }) => is !== "flowers");
        for (const { fill } of grass)
          assert.ok(contrast(fill, color) > 1.03 && contrast(fill, color) < 1.9, `${fill} on ${color}`);
        assert.equal(shapes.length - grass.length, [3, 9].includes(new Date(now).getMonth()) ? 1 : 0);
      }
});
