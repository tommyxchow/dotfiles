// What the numbers under the hills stand on: the hills' near meadow, which goes on to the sidebar's foot, with the same small marks in it all the way down.
// A nearer rise of grass runs along the bottom. Round each thing that stands on it the marks get fainter and fewer and then stop, along its own shape, so
// what reads on the ground's plain color reads here, and no edge shows where they stop (Tommy, 1/1: a plain strip under the whole row cut the grass off).
// It never moves, and it's a view of its own (`footer`, in main.js), so the numbers' own draws have nothing of it.
import { chance, seasonOf } from "./hills-day.js";
import { SEASONS } from "./hills-bay.js";
import { CELL, Cells, mix, painted, pathsOf } from "./hills-scene.js";
import { FOOT_IN, FOOT_OPEN, FOOT_TOP, ROUND } from "./shared/folded.js";

export const ROWS = FOOT_OPEN / CELL;
const MIDDLE = (FOOT_IN + (FOOT_OPEN - FOOT_TOP)) / 2 / CELL, // Of what stands on it, from the bottom.
  CLEAR = 1, // Cells round one with no mark in them,
  FADE = 2; // and how many more until the marks are as strong as anywhere.
// How far a cell is from the nearest thing on it, in cells, and 0 inside one. Each thing is { x, wide, tall } in px from the left, a ring one with `round`.
const awayFrom = (stands) => {
  const all = stands.map(({ x, wide, tall, round = false }) => ({
    at: (x + wide / 2) / CELL,
    across: wide / 2 / CELL,
    up: tall / 2 / CELL,
    round,
  }));
  return (x, y) =>
    Math.min(
      Infinity,
      ...all.map(({ at, across, up, round }) => {
        const [aside, over] = [Math.abs(x + 0.5 - at), Math.abs(y + 0.5 - MIDDLE)];
        return Math.max(
          0,
          (round ? Math.hypot(aside, over) - across : Math.hypot(Math.max(0, aside - across), Math.max(0, over - up))) -
            0.5,
        );
      }),
    );
};
const BAND = 7; // Rows, each with its own marks.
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
// `color` is the ground's own, `stands` what's on it, and `free` whether the sidebar has round corners. As shapes in cells from the strip's left and
// its bottom.
export function groundOf({ color, wide, now, free, stands }) {
  const cells = Math.floor(wide / CELL),
    [deep, shade, light] = [
      ["#040d09", 0.26],
      ["#040d09", 0.14],
      ["#fff4d8", 0.13],
    ].map(([to, part]) => mix(color, to, part)),
    { blooms } = SEASONS[seasonOf(now)],
    away = awayFrom(stands),
    top = (x) => Math.round(1 + 4.4 * wave(x, 67, 46)), // Long and low, or it is a torn edge.
    shapes = [],
    paint = (is, fill, draws) => {
      const its = new Cells(0, cells),
        faint = new Cells(0, cells),
        put = (into, x, y, long, high) => {
          for (let row = y; row < Math.min(y + high, ROWS); row++) {
            const corner = free ? cornerAt(row) : 0,
              left = Math.max(x, corner),
              right = Math.min(x + long, cells - corner);
            if (right > left) into.put(left, row, right - left);
          }
        };
      draws(
        (x, y, long = 1, high = 1) => put(its, x, y, long, high),
        // One of the marks all over it, which gives way to what stands there.
        (x, y, long = 1, high = 1) => {
          let near = Infinity;
          for (let i = 0; i < long; i++) for (let k = 0; k < high; k++) near = Math.min(near, away(x + i, y + k));
          const part = (near - CLEAR) / FADE;
          if (part > 0 && chance(x, 90 + y) < part) put(part < 1 ? faint : its, x, y, long, high);
        },
      );
      if (faint.runs.length) shapes.push({ is, fill: mix(color, fill, 0.5), runs: faint.runs });
      if (its.runs.length) shapes.push({ is, fill, runs: its.runs });
    },
    each = (step, seed, part, draws) => {
      for (let x = 0; x < cells; x += step) if (chance(x, seed) < part) draws(x);
    },
    // Marks all over it: in each `step` cells across and each band up, one with a chance of `part`, a little less toward the bottom.
    all = (step, seed, part, draws) => {
      for (let from = 0, n = 0; from < ROWS; from += BAND, n++)
        each(step, seed + 7 * n, part * (0.7 + (0.3 * from) / ROWS), (x) =>
          draws(
            x + Math.floor(step * chance(x, seed + 7 * n + 1)),
            from + Math.floor(BAND * chance(x, seed + 7 * n + 2)),
            n,
          ),
        );
    };
  paint("light", light, (_put, mark) => all(3, 120, 0.3, (x, y) => mark(x, y, 2 + Math.round(2 * chance(x, 63 + y)))));
  paint("shade", shade, (put, mark) => {
    each(1, 60, 1, (x) => put(x, 0, 1, top(x)));
    // Its blades stand in clumps.
    each(1, 68, 1, (x) => {
      if (chance(x, 76) < 0.45 * wave(x, 75, 17) ** 2) put(x, top(x), 1, 1 + Math.round(chance(x, 77)));
    });
  });
  // As dark as the land's own tufts just over it, or the foot would still be a calmer strip.
  paint("tufts", deep, (_put, mark) => all(3, 160, 0.5, (x, y) => mark(x, y, 1, 1 + Math.round(chance(x, 66 + y)))));
  paint("crest", light, (put) => each(3, 74, 0.26, (x) => put(x, top(x) - 1, 2)));
  paint("deep", deep, (put) =>
    each(1, 60, 1, (x) => put(x, 0, 1, Math.max(1, top(x) - 3 + Number(chance(x, 70) > 0.6)))),
  );
  if (blooms) paint("flowers", mix(color, blooms, 0.72), (_put, mark) => all(4, 200, 0.28, (x, y) => mark(x, y)));
  return shapes;
}
// The same as what Herdr paints. Made once for each look of it.
export const groundLook = ({ color, wide, now, free, stands }) =>
  `${color} ${wide} ${seasonOf(now)} ${free} ${stands.map((one) => `${one.x}+${one.wide}`)}`;
export const drawGround = (how) => painted(pathsOf(groundOf(how), { from: 0, high: ROWS }));
