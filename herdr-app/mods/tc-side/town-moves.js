// The clock of the hills at the sidebar's bottom (town-strip.js, which has when it runs). The fog, the cars and what those at work do have their
// places from it. At rest it stands still, so nothing appears as the pointer arrives: all of it goes on from where it is, and comes to a stop where it is.
//
// Its pace goes up to 1 and back to 0, so whatever turns it around halfway is as smooth. Herdr's own motions can't be held: a mark that turns
// follows a clock no panel can read (0.1.21), and what slides lays out the whole sidebar on every frame. A step here draws only the views that
// move, and with nothing moving there's no timer and no draw.

import { hushed } from "./shared/quiet.js";

export const STEP = 140; // In ms. Everything goes by whole cells, so more steps would show no more.
export const EASES = 900; // From standing still to its full pace, and back.
const LATE = 2 * STEP; // A step that came later than that counts as one of this, or everything would jump.
const STUCK = 2000; // With no step for this long its timer was lost with a view that went.

// Slow at both ends. It's asked for how far along it is, which goes up and down in a straight line, so it can turn around anywhere.
export const paceAt = (along) => along * along * (3 - 2 * along);

export class TownMoves {
  constructor() {
    this.at = 0; // The town's clock, in ms.
    this.along = 0; // How far it's on its way from standing still to its full pace.
    this.goes = false; // Where to: that pace, or a stop.
    this.steppedAt = -Infinity;
    this.chain = 0; // Which timer is its own: one that was late runs beside the one that took over for it.
    this.views = {}; // Those that move, by name.
  }
  // Said by each view that moves as it's drawn, for the time to draw it at. That goes on `every` so many ms, and in between it isn't drawn.
  // One that `rests` looks another way once it has stopped, so it's drawn that once more.
  seenBy(name, t, every, rests = false) {
    const view = t.motion.own?.entity;
    if (view) this.views[name] = { view, every, rests };
    return every * Math.floor(this.at / every);
  }
  get on() {
    return this.goes || this.along > 0;
  }
  // `may()` is asked before each step, and without it everything stands still where it is.
  go(cx, may) {
    this.goes = true;
    this.may = may;
    if (Date.now() - this.steppedAt > STUCK) {
      this.steppedAt = Date.now();
      this.chain++;
      this.next(cx);
    }
  }
  rest() {
    this.goes = false;
  }
  next(cx) {
    const { chain } = this;
    cx.timer.after(STEP, (cx) => {
      if (chain === this.chain) this.step(cx);
    });
  }
  step(cx, now = Date.now()) {
    if (!this.may()) this.goes = false;
    if (!this.may() || !this.on) {
      this.along = 0;
      this.steppedAt = -Infinity;
      for (const { view, rests } of Object.values(this.views)) if (rests) cx.notify(view);
      return;
    }
    const ms = Math.min(LATE, Math.max(0, now - this.steppedAt));
    this.steppedAt = now;
    // A draw in the middle of a slide would make that stutter, so it waits, and then starts off again.
    if (hushed()) this.along = 0;
    else {
      const was = paceAt(this.along),
        from = this.at;
      this.along = Math.min(1, Math.max(0, this.along + ((this.goes ? 1 : -1) * ms) / EASES));
      this.at += (ms * (was + paceAt(this.along))) / 2;
      for (const { view, every } of Object.values(this.views))
        if (Math.floor(from / every) !== Math.floor(this.at / every)) cx.notify(view);
    }
    this.next(cx);
  }
}
