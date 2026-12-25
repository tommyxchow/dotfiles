// The embers along the Inbox's top edge as facts, in the town's blocks (town.js): how hot each one is, and which of them are alive. The
// picture is drawn from this (draw-embers.mjs) and the panel lays what glows over it (embers.js), so the two can't disagree. It has no
// import but the town's numbers, so Node runs it as it is.

import { chance } from "./town.js";

export const LONG = 240, // How long the bed is, in blocks. It's longer than most sidebars and cut at the left, so a block is whole pixels.
  ROWS = 3, // How deep they go, in blocks, and
  HIGH = 7; // how deep their glow does. The Inbox's first word starts under that, so no word ever stands in it.

// From the coolest to the hottest. The first two are coals, which are most of it, and the last is the amber of a fire's heart, for a few.
// In light they're darker than they look here, since the town's light is on them, or the bed would have holes.
export const HEAT = {
  dark: ["#1d100f", "#331210", "#85291c", "#b5491f"],
  light: ["#8f6963", "#8f4b41", "#972a1b", "#a53a12"],
};
// What a live one glows up to, over that.
export const GLOWS = { dark: "#ff7f45", light: "#ea4019" };

const smooth = (x, seed) => {
  const i = Math.floor(x),
    part = x - i,
    by = part * part * (3 - 2 * part);
  return chance(i, seed) * (1 - by) + chance(i + 1, seed) * by;
};
// How hot each is, as rows from the edge down: 0 for none, then 1 to 4. One bed of coals, about two thirds of a second row, and
// under the hottest of that a spark or two. Lumps that hung down from it looked like something dripping (critic, 12/24). The heat lies in
// patches that are hottest in the middle, as in a fire: with each block's its own, it looked like static. It's warmer in a few places, which
// are far from evenly apart: where each is, how far it reaches and how warm it gets.
const WARM = [
  [24, 13, 0.8],
  [47, 6, 0.45],
  [101, 17, 1],
  [128, 7, 0.55],
  [186, 12, 0.9],
  [221, 9, 0.6],
];
const PATCH = 5; // About how wide one is, in blocks.
const warm = (x) => Math.max(...WARM.map(([at, half, most]) => most * Math.max(0, 1 - ((x - at) / half) ** 2)));
// At the right they cool and break up, since the sidebar ends there beside a round corner, and a hot one cut in half looked chopped off. At the
// left that's the window's edge.
export const ENDS = 10; // Over this many blocks.
const heatOf = (x, y) => {
  const end = Math.max(0, 1 - (LONG - 1 - x) / ENDS),
    heat = 0.75 * smooth(x / PATCH, 9) + 0.34 * warm(x) + 0.2 * (chance(x, 50 + y) - 0.5) - 0.6 * end;
  if (y === 0) {
    if (end > 0.5 && chance(x, 61) < end - 0.35) return 0;
    if (heat > 0.48) return heat > 0.93 ? 4 : heat > 0.69 ? 3 : 2;
    return !end && chance(x, 60) < 0.1 ? 2 : 1; // Or a dim stretch is a plain line.
  }
  if (y === 1) return heat > 0.8 ? 3 : heat > 0.56 ? 2 : heat > 0.36 ? 1 : 0;
  return y === 2 && heat > 0.82 && chance(x, 90) < 0.45 ? 2 : 0;
};
export const BED = Array.from({ length: ROWS }, (_, y) => Array.from({ length: LONG }, (_, x) => heatOf(x, y)));

// As they go out, each cools a step at a time, and a few in the middle of the hottest patches are the last to go. The first is them lit.
const LAST = 4; // One in this many of those.
export const STAGES = [
  (heat) => heat,
  (heat, isLast) => (isLast ? 3 : heat - 1),
  (heat, isLast) => (isLast ? 3 : heat - 2),
  (_, isLast) => (isLast ? 2 : 0),
];
export const isLast = (x, y) =>
  y === 0 && [x - 1, x, x + 1].every((at) => BED[0][at] >= 3) && Math.floor(chance(x, 85) * LAST) === 0;
export const heatAt = (x, y, stage) => Math.max(0, STAGES[stage](BED[y][x], isLast(x, y)));

// The live ones, each one block, or two side by side, spread along the whole of it. The amber ones stay as they are, since the glow is
// darker than they are. `at` is where in its round each is and `round` how long
// that takes, so no two go together.
const LIVE = 40; // Tries. Where a stretch has only dim coals there is none.
const glows = (x, y) => BED[y][x] === 2 || BED[y][x] === 3;
export const live = () => {
  const each = LONG / LIVE,
    all = [];
  for (let i = 0; i < LIVE; i++) {
    let best = null;
    for (let y = 0; y < ROWS; y++)
      for (let x = Math.ceil(i * each); x < (i + 1) * each - 1; x++) {
        const heat = BED[y][x] + 1.4 * chance(x, 200 + y);
        if (glows(x, y) && heat > (best?.heat ?? 0)) best = { x, y, heat };
      }
    if (!best) continue;
    const { x, y } = best;
    all.push({
      x,
      y,
      wide: glows(x + 1, y) && chance(x, 300) > 0.6 ? 2 : 1,
      at: chance(i, 400),
      round: 9000 + Math.round(chance(i, 500) * 8) * 1000,
    });
  }
  return all;
};
