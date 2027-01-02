// Tests for hills-ground.js. Run: node --test herdr-app/mods/tc-side/hills-ground.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod, theme } from "../../test/fake-host.mjs";

const { ROWS, groundOf } = await loadMod("tc-side/hills-ground.js"),
  { CELL, sceneOf } = await loadMod("tc-side/hills-scene.js"),
  { FOOT_IN, FOOT_OPEN, FOOT_TOP, ROUND } = await import("../../shared/folded.js"),
  { contrast, onGround } = await loadMod("../shared/look.js"),
  { RING } = await loadMod("tc-side/meters.js");
const cellsOf = (shapes) =>
  shapes.flatMap(({ runs }) =>
    runs.flatMap(({ x, y, wide }) => Array.from({ length: wide }, (_, i) => ({ x: x + i, y }))),
  );
const SEASONS = [0, 3, 6, 9].map((month) => new Date(2027, month, 12, 13).getTime());

// As the foot has them: the computer, three rings with their words, and Settings.
const sign = (x) => ({ x, wide: 14, tall: 14 }),
  standsIn = (wide) =>
    wide < 440
      ? [sign(16), ...[90, 120, 150].map((x) => ({ x, wide: RING, tall: RING, round: true })), sign(wide - 30)]
      : [
          sign(16),
          ...[0, 1, 2].flatMap((i) => {
            const x = wide - 360 + 110 * i;
            return [
              { x, wide: RING, tall: RING, round: true },
              { x: x + RING + 5, wide: 67, tall: 12 },
            ];
          }),
          sign(wide - 30),
        ],
  MIDDLE = (FOOT_IN + (FOOT_OPEN - FOOT_TOP)) / 2;
// How far a painted cell is from what stands there, in px, with 0 for under it.
const apart = ({ x, y }, one) => {
  const off = (at, from, to) => Math.max(0, from - (at + CELL), at - to),
    [left, up] = [x * CELL, y * CELL];
  if (!one.round)
    return Math.hypot(off(left, one.x, one.x + one.wide), off(up, MIDDLE - one.tall / 2, MIDDLE + one.tall / 2));
  const middle = one.x + one.wide / 2;
  return Math.max(0, Math.hypot(off(left, middle, middle), off(up, MIDDLE, MIDDLE)) - one.wide / 2);
};

test("the meadow's marks go on over all of the foot, beside each thing in it and under it, and never behind one", () => {
  for (const now of SEASONS)
    for (const wide of [240, 301, 440, 480, 576]) {
      const stands = standsIn(wide),
        its = cellsOf(groundOf({ color: "#86a34e", wide, now, free: true, stands }));
      for (const at of its) {
        assert.ok(
          at.y >= 0 && at.y < ROWS && at.x >= 0 && (at.x + 1) * CELL <= wide,
          `${at.x} ${at.y} is on the strip`,
        );
        for (const one of stands)
          assert.ok(apart(at, one) > 0, `${at.x} ${at.y} is behind what's at ${one.x}, ${wide} wide`);
      }
      // No four rows are bare, and no stretch of the whole foot is, but for what a thing takes.
      for (let y = 0; y + 4 <= ROWS; y++)
        assert.ok(
          its.some((at) => at.y >= y && at.y < y + 4),
          `rows ${y} to ${y + 3} are a bare strip, ${wide} wide`,
        );
      for (let x = 0; x + 80 <= wide; x += 20)
        assert.ok(
          its.some((at) => at.y > 6 && at.x * CELL >= x && at.x * CELL < x + 80),
          `nothing from ${x} on, ${wide} wide`,
        );
    }
});

test("the marks get fewer toward what stands there, so no line shows where they end", () => {
  // How many of the cells so far from it have a mark, over a year and four places.
  const share = (from, to) => {
      let [marked, all] = [0, 0];
      for (const now of SEASONS)
        for (const start of [90, 170, 250, 410]) {
          const one = { x: start, wide: 76, tall: 12 },
            its = cellsOf(groundOf({ color: "#86a34e", wide: 576, now, free: true, stands: [one] })),
            painted = new Set(its.map(({ x, y }) => `${x} ${y}`));
          for (let y = 7; y < ROWS; y++)
            for (let x = 0; x < 288; x++) {
              const far = apart({ x, y }, one);
              if (far < from || far >= to) continue;
              all++;
              marked += Number(painted.has(`${x} ${y}`));
            }
        }
      return marked / all;
    },
    [beside, near, beyond] = [share(0, 2), share(2, 8), share(12, 40)];
  assert.equal(beside, 0, "right beside a letter there's none");
  assert.ok(near > 0 && near < 0.75 * beyond, `${near} near and ${beyond} further off`);
});

test("a number would still read on the strongest mark there is beside it, at any hour and in any season", () => {
  for (const now of SEASONS)
    for (const hour of [0, 4, 7, 10, 13, 16, 18, 21])
      for (const dark of [true, false]) {
        const at = new Date(new Date(now).setHours(hour)).getTime(),
          color = sceneOf({ wide: 116, now: at, dark }).foot,
          { foreground } = onGround(theme(), color);
        for (const { is, fill, runs } of groundOf({ color, wide: 480, now: at, free: true, stands: standsIn(480) }))
          // None of it is ever under a number, so this is for one right beside it. What's only at the rise's foot is never near one.
          if (runs.some(({ y }) => y > 6))
            assert.ok(contrast(foreground, fill) >= 3, `${is} ${fill} by ${foreground}, ${hour}:00`);
      }
});

test("nothing painted sticks out of the sidebar's round corners", () => {
  for (const wide of [240, 301, 440])
    for (const { x, y } of cellsOf(
      groundOf({ color: "#86a34e", wide, now: SEASONS[1], free: true, stands: standsIn(wide) }),
    ))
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
          shapes = groundOf({ color, wide: 440, now: at, free: true, stands: standsIn(440) }),
          grass = shapes.filter(({ is }) => is !== "flowers");
        for (const { fill } of grass) assert.ok(contrast(fill, color) < 1.9, `${fill} on ${color}`);
        // Each has a fainter one of its own for near what stands there.
        for (const kind of new Set(grass.map(({ is }) => is)))
          assert.ok(
            Math.max(...grass.filter(({ is }) => is === kind).map(({ fill }) => contrast(fill, color))) > 1.03,
            `${kind} on ${color}`,
          );
        assert.equal(shapes.length > grass.length, [3, 9].includes(new Date(now).getMonth()));
      }
});
