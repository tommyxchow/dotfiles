// What moves in the small town at the sidebar's bottom (town-strip.js), for a few seconds at a time and then never by itself: smoke rises from
// the chimneys, snow, petals or leaves come down, and in a few windows the light goes out and on again. It starts as something ships, as a
// session finishes and as the pointer comes to rest there (`mayMove` has when not).
//
// All of it turns (town-wheels.js). On a wheel's left side what's on it rises, so a small one stands beside each chimney, as round as the painted
// smoke bends, and one with dark gaps passes behind each window.
// To take it out, have `mayMove` say false.

import { NEXT } from "./shared/motion.js";
import { hushed } from "./shared/quiet.js";
import { GROUND, BLOCK, MELTS, skyAt } from "./town.js";
import { HALVES, columnsOf, halfOf, luckOf, paceOf, turning } from "./town-wheels.js";

// How much is there from when on, in ms: half of it, all of it, and back. The sidebar is drawn once for each, which is all that a moment takes.
export const STAGES = [
  [0, 1],
  [500, HALVES],
  [5200, 1],
  [5700, 0],
];
// In blocks: how large each wheel is, and how far from its middle what's on it lies.
const PUFFS = { file: "town-puffs", size: 32, at: 12, ms: 12_500 },
  DARKS = { file: "town-dark", size: 60, at: 23, ms: 10_000 };
const CHIMNEYS = 6, // Over how many of them it smokes, in an opening this large,
  SMOKE_WIDE = 12,
  SMOKE_HIGH = 12,
  PANES = 5; // and how many windows go dark.
const SMOKE = { night: "#aeb9cb", dawn: "#e6d3d0", day: "#f4f6f8", dusk: "#e2bfa8" },
  DARK = { night: "#1b2140", dawn: "#2b2a48", day: "#36465e", dusk: "#33264a" }; // A window with its light out.

// The wheels of the `nth` time, each { wheel, x, y, ms, color, its opening's left, bottom, wide and high }, in the picture's blocks from its left
// and its bottom. `x` and `y` are the wheel's middle. Ones of the same kind turn at their own pace, so no two show the same.
export function wheelsOf(nth, { now, stripHigh, spots }) {
  if (!spots) return [];
  const sky = skyAt(now),
    luck = luckOf(nth),
    pace = paceOf(luck),
    pick = (list, most, n) =>
      list
        .map((one, i) => ({ one, by: luck(i, n) }))
        .sort((a, b) => a.by - b.by)
        .slice(0, most)
        .map(({ one }) => one);
  const columns = columnsOf(now, { nth, ground: GROUND, top: () => stripHigh - MELTS / 2 });
  // It ends a little under the place's edge, so not over a roof with hardly any sky left.
  const over = ([, y]) => Math.min(SMOKE_HIGH, stripHigh - 2 - y),
    open = spots.smoke.filter((one) => over(one) > SMOKE_HIGH / 2);
  const smoke = pick(open, CHIMNEYS, 21).map(([x, y], i) => ({
    wheel: PUFFS,
    x: x + PUFFS.at,
    y,
    ms: pace(PUFFS.ms, i, 22),
    color: SMOKE[sky],
    left: x - 3,
    bottom: y,
    wide: SMOKE_WIDE,
    high: over([x, y]),
  }));
  const panes = pick(spots.panes, PANES, 31).map(([x, y, wide, high], i) => ({
    wheel: DARKS,
    x: x + wide / 2 - DARKS.at,
    y: y + high / 2,
    ms: pace(DARKS.ms, i, 32),
    color: DARK[sky],
    left: x,
    bottom: y,
    wide,
    high,
  }));
  return [...panes, ...smoke, ...columns];
}

export class TownMoves {
  // `paint(cx)` draws the sidebar's own view, which is where these have to be.
  constructor(paint) {
    this.paint = paint;
    this.nth = 0;
    this.halves = 0; // How much of it is there.
    this.run = null;
  }
  get on() {
    return this.run !== null;
  }
  // `may()` is asked again before more comes in, and the view asks it in between (`check`).
  start(cx, may) {
    if (this.on || !may()) return false;
    this.nth++;
    const run = (this.run = { may });
    for (const [ms, halves] of STAGES) {
      const next = (cx) => {
        if (this.run !== run) return;
        // A draw in the middle of a slide would make that stutter, so it ends once that's over.
        if (hushed()) return cx.timer.after(hushed() + NEXT, (cx) => this.run === run && this.stop(cx));
        if (!this.check(cx)) return;
        if (!halves) return this.stop(cx);
        this.halves = halves;
        this.paint(cx);
      };
      if (ms) cx.timer.after(ms, next);
      else next(cx);
    }
    return true;
  }
  // Whatever comes up in the middle ends it. Says whether it goes on.
  check(cx) {
    if (this.on && !this.run.may()) this.stop(cx);
    return this.on;
  }
  stop(cx) {
    if (!this.on) return;
    this.run = null;
    this.halves = 0;
    this.paint(cx);
  }
  // `at` is where the picture lies: its left, how far its bottom is under the place's, and how large it's shown.
  draw(picture, { left, bottom, its }) {
    if (!this.on || !picture?.spots) return [];
    const px = BLOCK * its;
    return halfOf(wheelsOf(this.nth, picture), this.halves).map((one) => turning(one, { left, bottom, px }));
  }
}
