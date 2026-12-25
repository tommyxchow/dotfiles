// The clock of the hills at the sidebar's bottom (town-strip.js, which has when it runs). The fog, the cars and what those at work do have their
// places from it. With nobody pointing at it only the cars go on, a cell every two seconds, and at night a window in the far city goes on or off now and
// then. Under the pointer or on news all of it goes, from where it is, and then it's back to that. So nothing appears as the pointer arrives.
//
// Its pace goes up to 1 and back to 0, so whatever turns it around halfway is as smooth. Herdr's own motions can't be held: a mark that turns
// follows a clock no panel can read (0.1.21), and what slides lays out the whole sidebar on every frame. A step here draws only the views that
// move. Where it may not even go slowly there's no timer and no draw.

import { hushed } from "./shared/quiet.js";

export const STEP = 140; // In ms. Everything goes by whole cells, so more steps would show no more.
export const EASES = 900; // From standing still to its full pace, and back.
export const SLOW = 2000; // From one step to the next with nobody pointing at it. Each costs about 20 ms, most of it Herdr laying the window out again.
const LATE = 2 * STEP; // A step that came later than that counts as one of this, or everything would jump.
const STUCK = 2000; // With no step for this long past its time its timer was lost with a view that went.

// Slow at both ends. It's asked for how far along it is, which goes up and down in a straight line, so it can turn around anywhere.
export const paceAt = (along) => along * along * (3 - 2 * along);

export class TownMoves {
  constructor() {
    this.at = 0; // The town's clock, in ms.
    this.road = 0; // The cars' own, which goes on slowly as that one stands,
    this.lived = 0; // and the far windows', which goes on as evenly under the pointer, or they'd sparkle.
    this.along = 0; // How far it's on its way from standing still to its full pace.
    this.goes = false; // Where to: that pace, or a stop.
    this.steppedAt = -Infinity;
    this.chain = 0; // Which timer is its own: one that was late runs beside the one that took over for it.
    this.views = {}; // Those that move, by name.
    this.swings = false; // Whether a view that `rests` was last drawn on its way.
  }
  // Said by each view that moves as it's drawn, for the time to draw it at. That goes on `every` so many ms, and in between it isn't drawn.
  // One that `rests` looks another way once it has stopped, so it's drawn that once more. `by` is the clock it goes by, and it's forgotten once
  // it's no longer `there()`.
  seenBy(name, t, every, { rests = false, by = "at", there = () => true } = {}) {
    const view = t.motion.own?.entity;
    if (view) this.views[name] = { view, every, rests, by, there };
    return every * Math.floor(this[by] / every);
  }
  // Whether all of it moves, or is on its way to or from that.
  get on() {
    return this.goes || this.along > 0;
  }
  // `may()` is asked before each step, and without it everything but the cars stands still where it is.
  go(cx, may) {
    const isNew = !this.on;
    this.goes = true;
    this.may = may;
    if (isNew || this.isStuck) this.starts(cx); // Now, and not once the slow step it waits for is over.
  }
  rest() {
    this.goes = false;
  }
  // Has the cars go on by themselves for as long as `may()`, which is asked before each step too.
  idles(cx, may) {
    this.mayIdle = may;
    if (this.isStuck && may()) this.starts(cx);
  }
  get isStuck() {
    return Date.now() - this.steppedAt > STUCK + (this.on ? 0 : SLOW);
  }
  starts(cx) {
    this.steppedAt = Date.now();
    this.chain++;
    this.next(cx);
  }
  next(cx) {
    const { chain } = this;
    cx.timer.after(this.on ? STEP : SLOW, (cx) => {
      if (chain === this.chain) this.step(cx);
    });
  }
  step(cx, now = Date.now()) {
    if (this.on && !this.may()) this.goes = Boolean((this.along = 0));
    this.settles(cx);
    if (!this.on && !this.swings && !this.mayIdle?.()) {
      this.steppedAt = -Infinity;
      return;
    }
    const ms = Math.min(LATE, Math.max(0, now - this.steppedAt));
    this.steppedAt = now;
    // A draw in the middle of a slide would make that stutter, so it waits, and then starts off again.
    if (hushed()) this.along = 0;
    else if (this.on || this.mayIdle?.()) {
      const from = { at: this.at, road: this.road };
      if (this.on) {
        const was = paceAt(this.along);
        this.swings = true;
        this.along = Math.min(1, Math.max(0, this.along + ((this.goes ? 1 : -1) * ms) / EASES));
        const went = (ms * (was + paceAt(this.along))) / 2,
          slow = STEP / SLOW;
        this.at += went;
        this.road += ms * slow + went * (1 - slow);
        this.lived += ms;
        this.settles(cx);
      } else {
        this.road += STEP; // Exactly one, however late the timer came, or now and then a step would show nothing.
        this.lived += SLOW;
      }
      for (const [name, { every, by, there }] of Object.entries(this.views))
        if (!there()) delete this.views[name];
        else if (Math.floor(from[by] / every) !== Math.floor(this[by] / every)) this.draws(name, cx);
    }
    this.next(cx);
  }
  // Has those that rest drawn once more after it stopped, though not in the middle of a slide.
  settles(cx) {
    if (this.on || !this.swings || hushed()) return;
    this.swings = false;
    for (const [name, { rests }] of Object.entries(this.views)) if (rests) this.draws(name, cx);
  }
  // Herdr throws for a view that has gone, and that would be the end of the clock for all the others.
  draws(name, cx) {
    try {
      cx.notify(this.views[name].view);
    } catch {
      delete this.views[name];
    }
  }
  // Those are no longer drawn.
  forgets(...names) {
    for (const name of names) delete this.views[name];
  }
}
