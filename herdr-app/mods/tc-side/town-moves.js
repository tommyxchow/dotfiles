// What moves in the small town at the sidebar's bottom (town-strip.js, which has when): snow, petals or leaves come down over it. At rest the
// same ones hang in the air, so nothing appears as the pointer arrives. They only go on from where they are, and come to a stop where they are.
//
// Everything's place comes from one clock of the town's own, whose pace goes up to 1 and back to 0, so whatever turns it around halfway is as
// smooth. Herdr's own motions can't be held: a mark that turns follows a clock no panel can read (0.1.21), and what slides lays out the whole
// sidebar on every frame. A step here draws this view alone, and with nothing moving there's no timer and no draw.

import { div } from "gpui-kit";
import { hushed } from "./shared/quiet.js";
import { BLOCK, GROUND, MELTS, STRIP_HIGH, WIDE, chance, fallColors } from "./town.js";

export const STEP = 80; // In ms. What moves here goes about a pixel a step, so more of them would show no more.
export const EASES = 700; // From standing still to its full pace, and back.
const LATE = 3 * STEP; // A step that came later than that counts as one of this, or everything would jump.
const STUCK = 2000; // With no step for this long its timer was lost with a view that went.

// Slow at both ends. It's asked for how far along it is, which goes up and down in a straight line, so it can turn around anywhere.
export const paceAt = (along) => along * along * (3 - 2 * along);

// How many there are across and down, each somewhere in a place of its own, so they lie as evenly as if someone had placed them.
const ACROSS = 9,
  DOWN = 3;
const SLOW = 9, // In px a second.
  FAST = 15,
  SWAYS = 5, // In px to each side, once in so many px down.
  EVERY = 70,
  FADES = 0.16; // This much of its way is where it comes in and goes, or it would pop up at the top.
// Where they fall in a picture as high as on most days, in px. All of them are placed in that and only then made as large as the town is, or
// one more px of it would move each by more the longer they have fallen. Under more sky than that they stand as high over the ground.
const FIELD = { wide: WIDE * BLOCK, high: (STRIP_HIGH - MELTS / 2 - GROUND) * BLOCK };
// Where each is once the town's clock says `at`, in px from the picture's left and the top of where they fall, `wide` and `high`.
export function fallsAt(at, now, { wide, high }) {
  const colors = fallColors(now) ?? [];
  if (!colors.length) return [];
  const its = wide / FIELD.wide;
  return Array.from({ length: ACROSS * DOWN }, (_, i) => {
    const luck = (n) => chance(i, n),
      way =
        ((Math.floor(i / ACROSS) + luck(1)) / DOWN + ((SLOW + (FAST - SLOW) * luck(2)) * at) / 1000 / FIELD.high) % 1,
      y = way * FIELD.high;
    return {
      x:
        its *
        ((((i % ACROSS) + 0.15 + 0.7 * luck(3)) / ACROSS) * FIELD.wide +
          SWAYS * Math.sin((y / EVERY) * 2 * Math.PI + 7 * luck(4))),
      y: high - its * (FIELD.high - y),
      size: luck(5) > 0.6 ? 3 : 2,
      color: colors[i % colors.length],
      shows: Math.min(1, way / FADES, (1 - way) / FADES),
    };
  });
}

export class TownMoves {
  constructor() {
    this.at = 0; // The town's clock, in ms.
    this.along = 0; // How far it's on its way from standing still to its full pace.
    this.goes = false; // Where to: that pace, or a stop.
    this.steppedAt = -Infinity;
    this.chain = 0; // Which timer is its own: one that was late runs beside the one that took over for it.
    this.view = null; // The one they're drawn in.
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
      return;
    }
    const ms = Math.min(LATE, Math.max(0, now - this.steppedAt));
    this.steppedAt = now;
    // A draw in the middle of a slide would make that stutter, so it waits, and then starts off again.
    if (hushed()) this.along = 0;
    else {
      const was = paceAt(this.along);
      this.along = Math.min(1, Math.max(0, this.along + ((this.goes ? 1 : -1) * ms) / EASES));
      this.at += (ms * (was + paceAt(this.along))) / 2;
      if (this.view) cx.notify(this.view);
    }
    this.next(cx);
  }
  // Over `picture`, which starts at `left`, is shown `its` times as large, and stands in a place this `high`.
  draw(t, picture, { left, high, its }) {
    this.view = t.motion.own?.entity ?? null;
    const px = BLOCK * its,
      top = (MELTS / 2) * px,
      falls = { wide: WIDE * px, high: high - top - GROUND * px };
    return div()
      .size_full()
      .children(
        fallsAt(this.at, picture.now, falls).map(({ x, y, size, color, shows }) =>
          div()
            .absolute()
            .left(left + x)
            .top(top + y)
            .size(size)
            .bg(color)
            .opacity(shows),
        ),
      );
  }
}
