// How snow, petals and leaves come down over the town, in its card (shipped-card.js) and at the sidebar's bottom (town-moves.js): on wheels much
// larger than the town, each turning behind an opening that shows only its right side, where what's on it comes down.
//
// Turning is the one motion Herdr draws without laying out the sidebar around it (docs/mods.md, "A mark that turns"). Three layers that slid
// down took most of a core for as long as they did, and this takes nothing more than the ring of a session at work, for a step draws both.
// Herdr turns everything by one clock of its own, so nobody can say what of a wheel shows first. So they come and go one half after the other.

import { div, svg } from "gpui-kit";
import { WIDE, chance, fallColors } from "./town.js";

// In blocks: how large the wheel is, and how far from its middle what's on it lies.
const FLAKES = { file: "town-flakes", size: 276, near: 86, far: 136, ms: 42_000 };
// Five columns side by side have a wheel each. With one across the whole town the snow at its far side would fall three times as fast.
const COLUMNS = 5,
  COLUMN = 46;
export const HALVES = 2;

// Chance for one of the `nth` time, and how fast it turns by that, so no two show the same.
export const luckOf = (nth) => (i, n) => chance(i + nth * 131, n);
export const paceOf = (luck) => (ms, i, n) => Math.round(ms * (0.85 + luck(i, n) * 0.3));

// What comes down in the `nth` opening over the whole width, from `top(left, right)` to the ground, each { wheel, x, y, ms, color, its opening's
// left, bottom, wide and high }, in the picture's blocks from its left and its bottom. `x` and `y` are the wheel's middle.
export function columnsOf(now, { nth, ground, top }) {
  const colors = fallColors(now),
    pace = paceOf(luckOf(nth));
  if (!colors) return [];
  return Array.from({ length: COLUMNS }, (_, i) => {
    const left = Math.round((i * (WIDE - COLUMN)) / (COLUMNS - 1)),
      high = top(left, left + COLUMN) - ground,
      aside = Math.sqrt(FLAKES.near ** 2 - (high / 2) ** 2); // So its upper and lower corners have some too.
    return {
      wheel: FLAKES,
      x: left - aside,
      y: ground + high / 2,
      ms: pace(FLAKES.ms, i, 11),
      color: colors[i % colors.length],
      left,
      bottom: ground,
      wide: COLUMN,
      high,
    };
  });
}
export const halfOf = (wheels, halves) => wheels.filter((_, i) => i % HALVES < halves);
// One of them, over a picture whose left and bottom are there and whose blocks are `px` large.
export function turning(one, { left, bottom, px }) {
  return div()
    .absolute()
    .left(left + one.left * px)
    .bottom(bottom + one.bottom * px)
    .w(one.wide * px)
    .h(one.high * px)
    .overflow_hidden()
    .child(
      svg(`mods/tc-side/${one.wheel.file}.svg`)
        .absolute()
        .left((one.x - one.left - one.wheel.size / 2) * px)
        .bottom((one.y - one.bottom - one.wheel.size / 2) * px)
        .size(one.wheel.size * px)
        .text_color(one.color)
        .spin(one.ms),
    );
}
