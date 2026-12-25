// What moves in the small town at the sidebar's bottom (town-strip.js, which has when). Smoke rises from the chimneys for as long as a session is at
// work. For a few seconds at a time, and for as long as the pointer rests there, cars go over the bridge too, snow, petals or leaves come down,
// and in a few windows the light goes out and on again.
//
// All of it turns (town-marks.js, town-wheels.js), in the sidebar's own view, beside the ring of a session at work, which is drawn anew at
// each step anyway. To take it out, have `canMove` in town-strip.js say false.

import { NEXT } from "./shared/motion.js";
import { hushed } from "./shared/quiet.js";
import { GROUND, BLOCK, MELTS, skyAt } from "./town.js";
import { carsOn, darkIn, smokeOver } from "./town-marks.js";
import { HALVES, columnsOf, halfOf, turning } from "./town-wheels.js";

// Half of it comes first, then all of it, and it goes the same way. The sidebar is drawn once for each, which is all that a moment takes.
export const APART = 500; // In ms, between the two.
export const LASTS = 5200; // At least, and longer while it's asked to.
const ASKS = 300; // How often it's asked then.
const PANES = 5; // How many windows go dark.

const howOf = (nth, { now, stripHigh }) => ({ nth, sky: skyAt(now), high: stripHigh });
// The wheels of the `nth` moment, and the ones of the smoke, which are always the same.
export const wheelsOf = (nth, picture) =>
  picture.spots
    ? [
        ...carsOn(picture.spots.road, howOf(nth, picture)),
        ...darkIn(picture.spots.panes, { ...howOf(nth, picture), most: PANES }),
        ...columnsOf(picture.now, { nth, ground: GROUND, top: () => picture.stripHigh - MELTS / 2 }),
      ]
    : [];
export const smokeOf = (picture) => (picture.spots ? smokeOver(picture.spots.smoke, howOf(0, picture)) : []);

export class TownMoves {
  // `paint(cx)` draws the sidebar's own view, which is where these have to be.
  constructor(paint) {
    this.paint = paint;
    this.nth = 0;
    this.halves = 0; // How much of a moment is there.
    this.run = null;
  }
  get on() {
    return this.run !== null;
  }
  // `may()` is asked again before each step, and the view asks it in between (`check`). It goes on while `stays()`.
  start(cx, may, stays = () => false) {
    if (this.on || !may()) return false;
    this.nth++;
    const run = (this.run = { may });
    const show = (halves) => (cx) => {
      if (!halves) return this.stop(cx);
      this.halves = halves;
      this.paint(cx);
    };
    const after = (ms, step) =>
      cx.timer.after(ms, (cx) => {
        if (this.run !== run) return;
        // A draw in the middle of a slide would make that stutter, so it ends once that's over.
        if (hushed()) return cx.timer.after(hushed() + NEXT, (cx) => this.run === run && this.stop(cx));
        if (this.check(cx)) step(cx);
      });
    show(1)(cx);
    after(APART, show(HALVES));
    const ends = (cx) => {
      if (stays()) return after(ASKS, ends);
      show(1)(cx);
      after(APART, show(0));
    };
    after(LASTS, ends);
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
  // `at` is where the picture lies: its left, how far its bottom is under the place's, and how large it's shown. `smokes` is whether the chimneys do.
  draw(picture, smokes, { left, bottom, its }) {
    const moves = this.on && picture?.spots ? halfOf(wheelsOf(this.nth, picture), this.halves) : [];
    return [...moves, ...((smokes || this.on) && picture ? smokeOf(picture) : [])].map((one) =>
      turning(one, { left, bottom, px: BLOCK * its }),
    );
  }
}
