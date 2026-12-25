// The embers along the Inbox's top edge as facts, in the town's blocks (town.js): how hot each one is, and which of them are alive. The
// picture is drawn from this (draw-embers.mjs) and the panel lays what glows over it (embers.js), so the two can't disagree. It has no
// import but the town's numbers, so Node runs it as it is.

import { chance } from "./town.js";

export const LONG = 240, // How long the bed is, in blocks. It's longer than most sidebars and cut at both sides, so a block is whole pixels.
  ROWS = 4, // How deep they go, in blocks, and
  HIGH = 7; // how deep their glow does. The Inbox's first word starts under that, so no word ever stands in it.

// From the coolest to the hottest. The first two are coals, which are most of it, and the last is the amber of a fire's heart, for a few.
// In light they're darker than they look here, since the town's light is on them, or the bed would have holes.
export const HEAT = {
  dark: ["#1d100f", "#331210", "#85291c", "#b5491f"],
  light: ["#8f6b63", "#8e5145", "#972f1a", "#a53a12"],
};
// What a live one glows up to, over that.
export const GLOWS = { dark: "#ff7f45", light: "#ee4a1a" };

const smooth = (x, seed) => {
  const i = Math.floor(x),
    part = x - i,
    by = part * part * (3 - 2 * part);
  return chance(i, seed) * (1 - by) + chance(i + 1, seed) * by;
};
// How hot each is, as rows from the edge down: 0 for none, then 1 to 4. One bed of coals with no gap in it, half of a second row, and
// under that a few sparks on their own. Lumps that hung down from it looked like something dripping (critic, 12/24). It's warmer in a few
// places, which are far from evenly apart: where each is, how far it reaches and how warm it gets.
const WARM = [
  [24, 13, 0.8],
  [47, 6, 0.45],
  [101, 17, 1],
  [128, 7, 0.55],
  [186, 12, 0.9],
  [221, 9, 0.6],
];
const warm = (x) => Math.max(...WARM.map(([at, half, most]) => most * Math.max(0, 1 - ((x - at) / half) ** 2)));
const heatOf = (x, y) => {
  const by = chance(x, 50 + y);
  if (y === 0) return by < 0.03 * warm(x) ? 4 : by < 0.02 + 0.3 * warm(x) ? 3 : by > 0.62 - 0.2 * warm(x) ? 2 : 1;
  if (y === 1)
    return by > 0.3 + 0.42 * smooth(x / 5, 9) + 0.3 * warm(x) ? 0 : by < 0.16 * warm(x) ? 3 : by < 0.3 ? 2 : 1;
  return by < (y === 2 ? 0.02 + 0.1 * warm(x) : 0.045 * warm(x)) ? 3 - (y === 3) : 0;
};
export const BED = Array.from({ length: ROWS }, (_, y) => Array.from({ length: LONG }, (_, x) => heatOf(x, y)));

// As they go out, each cools a step at a time, and the few that were hottest are the last to go. The first is them lit.
const LAST = 7; // One in this many of the hot ones.
export const STAGES = [
  (heat) => heat,
  (heat) => heat - 1,
  (heat, isLast) => (isLast ? 3 : heat - 2),
  (_, isLast) => (isLast ? 2 : 0),
];
export const isLast = (x, y) => BED[y][x] >= 3 && Math.floor(chance(x, 77 + y) * LAST) === 0;
export const heatAt = (x, y, stage) => Math.max(0, STAGES[stage](BED[y][x], isLast(x, y)));

// The live ones, each one block, or two side by side, spread along the whole of it. `at` is where in its round each is and `round` how long
// that takes, so no two go together.
const LIVE = 28;
export const live = () => {
  const each = LONG / LIVE,
    all = [];
  for (let i = 0; i < LIVE; i++) {
    let best = null;
    for (let y = 0; y < ROWS - 1; y++)
      for (let x = Math.ceil(i * each); x < (i + 1) * each - 1; x++) {
        const heat = BED[y][x] + 1.4 * chance(x, 200 + y);
        if (BED[y][x] >= 2 && heat > (best?.heat ?? 0)) best = { x, y, heat };
      }
    if (!best) continue;
    const { x, y } = best;
    all.push({
      x,
      y,
      wide: BED[y][x + 1] >= 2 && chance(x, 300) > 0.6 ? 2 : 1,
      at: chance(i, 400),
      round: 9000 + Math.round(chance(i, 500) * 8) * 1000,
    });
  }
  return all;
};
