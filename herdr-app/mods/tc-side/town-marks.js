// What can move in the town on its card (card-moves.js) and in the small one at the sidebar's bottom (town-moves.js) alike: smoke from the chimneys,
// and windows that go dark and on again. Each gives its wheels for `turning` in town-wheels.js, as { wheel, x, y, ms, color,
// its opening's left, bottom, wide and high }, in the picture's blocks from its left and its bottom, where `x` and `y` are the wheel's middle.
// Ones of the same kind turn at their own pace, so no two show the same. The places are out of the picture's spots (town-spots.mjs).

import { luckOf, paceOf } from "./town-wheels.js";

// In blocks: how large each wheel is, and how far from its middle what's on it lies.
const PUFFS = { file: "town-puffs", size: 32, at: 12, ms: 12_500 },
  DARKS = { file: "town-dark", size: 60, at: 23, ms: 10_000 };
const SMOKE_WIDE = 12, // A chimney's opening.
  SMOKE_HIGH = 12;
const SMOKE = { night: "#aeb9cb", dawn: "#e6d3d0", day: "#f4f6f8", dusk: "#e2bfa8" },
  DARK = { night: "#1b2140", dawn: "#2b2a48", day: "#36465e", dusk: "#33264a" }; // A window with its light out.

// `most` of a list, by the chance of the `nth` time.
const pick = (list, most, nth, n) =>
  list
    .map((one, i) => ({ one, by: luckOf(nth)(i, n) }))
    .sort((a, b) => a.by - b.by)
    .slice(0, most)
    .map(({ one }) => one);

// On a wheel's left side what's on it rises, so a small one stands beside each chimney, as round as the painted smoke bends. It ends a little under
// the picture's `high`, so there's none over a roof with hardly any sky left.
export function smokeOver(chimneys, { nth, sky, high, most = Infinity }) {
  const over = ([, y]) => Math.min(SMOKE_HIGH, high - 2 - y),
    open = chimneys.filter((one) => over(one) > SMOKE_HIGH / 2);
  return pick(open, most, nth, 21).map(([x, y], i) => ({
    wheel: PUFFS,
    x: x + PUFFS.at,
    y,
    ms: paceOf(luckOf(nth))(PUFFS.ms, i, 22),
    color: SMOKE[sky],
    left: x - 3,
    bottom: y,
    wide: SMOKE_WIDE,
    high: over([x, y]),
  }));
}

// A wheel with dark gaps passes behind each window.
export const darkIn = (panes, { nth, sky, most }) =>
  pick(panes, most, nth, 31).map(([x, y, wide, high], i) => ({
    wheel: DARKS,
    x: x + wide / 2 - DARKS.at,
    y: y + high / 2,
    ms: paceOf(luckOf(nth))(DARKS.ms, i, 32),
    color: DARK[sky],
    left: x,
    bottom: y,
    wide,
    high,
  }));
