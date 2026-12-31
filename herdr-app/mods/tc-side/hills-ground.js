// What the numbers under the hills stand on: the hills' near meadow, which goes on to the sidebar's foot. A nearer rise of grass runs along the bottom, the
// last tufts come down from the top, and a few strokes lie between the computer's icon and the meters. Nothing is painted behind a number or a
// ring, so what reads on the ground's plain color reads here. It never moves, and it's a view of its own (`footer`, in main.js), so the numbers'
// own draws have nothing of it.
import { chance, seasonOf } from "./hills-day.js";
import { SEASONS } from "./hills-bay.js";
import { CELL, Cells, mix, painted, pathsOf } from "./hills-scene.js";
import { FOOT_OPEN, ROUND } from "./shared/folded.js";

export const ROWS = FOOT_OPEN / CELL,
  NUMBERS = [6, 18]; // The rows a ring is in, from the bottom.
const WEST = 3; // Cells to each side of what stands beside the gap.
// From 0 to 1 and back in soft waves, about `by` cells from one to the next.
const wave = (x, seed, by) => {
  const i = Math.floor(x / by),
    part = x / by - i,
    soft = part * part * (3 - 2 * part);
  return chance(i, seed) * (1 - soft) + chance(i + 1, seed) * soft;
};
// How many cells the round corner takes from a row.
const cornerAt = (y) => {
  const up = ROUND - y * CELL;
  return up > 0 ? Math.ceil((ROUND - Math.sqrt(ROUND ** 2 - up ** 2)) / CELL) : 0;
};
// `color` is the ground's own, `gap` where nothing stands, from one px to another, and `free` whether the sidebar has round corners. As shapes in
// cells from the strip's left and its bottom.
export function groundOf({ color, wide, now, free, gap }) {
  const cells = Math.floor(wide / CELL),
    [deep, shade, light] = [
      ["#040d09", 0.26],
      ["#040d09", 0.14],
      ["#fff4d8", 0.13],
    ].map(([to, part]) => mix(color, to, part)),
    { blooms } = SEASONS[seasonOf(now)],
    top = (x) => Math.round(1 + 4.4 * wave(x, 67, 46)), // Long and low, or it is a torn edge.
    from = gap ? Math.ceil(gap[0] / CELL) + WEST : 0,
    to = gap ? Math.floor(gap[1] / CELL) - WEST : 0,
    shapes = [],
    paint = (is, fill, draws) => {
      const its = new Cells(0, cells);
      draws((x, y, long = 1, high = 1) => {
        for (let row = y; row < Math.min(y + high, ROWS); row++) {
          const isNumbers = row >= NUMBERS[0] && row < NUMBERS[1],
            corner = free ? cornerAt(row) : 0,
            left = Math.max(x, isNumbers ? from : corner),
            right = Math.min(x + long, isNumbers ? to : cells - corner);
          if (right > left) its.put(left, row, right - left);
        }
      });
      if (its.runs.length) shapes.push({ is, fill, runs: its.runs });
    },
    each = (step, seed, part, draws) => {
      for (let x = 0; x < cells; x += step) if (chance(x, seed) < part) draws(x);
    };
  paint("light", light, (put) => {
    each(2, 61, 0.26, (x) => put(x, NUMBERS[1] + Math.floor(3 * chance(x, 62)), 2 + Math.round(2 * chance(x, 63))));
    each(3, 78, 0.28, (x) =>
      put(x, NUMBERS[0] + 1 + Math.floor(10 * chance(x, 79)), 2 + Math.round(2 * chance(x, 80))),
    );
  });
  paint("shade", shade, (put) => {
    each(1, 60, 1, (x) => put(x, 0, 1, top(x)));
    // Its blades stand in clumps.
    each(1, 68, 1, (x) => {
      if (chance(x, 76) < 0.45 * wave(x, 75, 17) ** 2)
        put(x, top(x), 1, Math.min(NUMBERS[0] - top(x), 1 + Math.round(chance(x, 77))));
    });
    each(3, 64, 0.42, (x) => put(x, NUMBERS[1] + Math.floor(2 * chance(x, 65)), 1, 1 + Math.round(chance(x, 66))));
    each(5, 81, 0.35, (x) => put(x, NUMBERS[0] + 1 + Math.floor(9 * chance(x, 82)), 1, 2));
  });
  paint("crest", light, (put) => each(2, 74, 0.45, (x) => put(x, top(x) - 1, 2)));
  paint("deep", deep, (put) =>
    each(1, 60, 1, (x) => put(x, 0, 1, Math.max(1, top(x) - 3 + Number(chance(x, 70) > 0.6)))),
  );
  if (blooms)
    paint("flowers", mix(color, blooms, 0.72), (put) => {
      each(3, 71, 0.3, (x) => put(x, 1 + Math.round(4 * chance(x, 72))));
      each(3, 73, 0.16, (x) => put(x, NUMBERS[1] + Math.round(2 * chance(x, 74))));
      each(4, 83, 0.35, (x) => put(x, NUMBERS[0] + 1 + Math.floor(10 * chance(x, 84))));
    });
  return shapes;
}
// The same as what Herdr paints. Made once for each look of it.
export const groundLook = ({ color, wide, now, free, gap }) =>
  `${color} ${wide} ${seasonOf(now)} ${free} ${gap?.map((x) => Math.round(x / CELL)) ?? ""}`;
export const drawGround = (how) => painted(pathsOf(groundOf(how), { from: 0, high: ROWS }));
