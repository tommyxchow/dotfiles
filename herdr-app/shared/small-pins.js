// The pinned tabs at the start of a row, for the window's tabs and the open docs alike: each a small tile (pin-tile.js) that stands before what
// goes sideways, and only the open one has its name too. How much room each takes, when a name comes, and how one says that it stays.

import { HELD, NEXT, isStill } from "./motion.js";
import { PINS_APART, PIN_TILE, ROW } from "./look.js";
import { NARROW, TAB_MOST, inSteps } from "./tab-strip.js";
import { SLIDE } from "./tab-drag.js";
import { TabNames } from "./tab-name.js";

// What's clear around a tile in its tab, and what's between them and the other tabs, among the places a tab can be dragged to.
export const TILED = (ROW - PIN_TILE) / 2,
  SEAM = "pins|tabs";
/** @type {Transition} */
export const NUDGE = { duration: 60, easing: "ease-out" };
// A name that hasn't come by now has lost its timer.
const LATE_MS = 1000;
const sum = (list) => list.reduce((some, one) => some + one, 0);

export class SmallPins {
  // `few` is how many show before the rest go behind a count, which comes from one more than that and the count on.
  constructor(strip, few = Infinity) {
    this.strip = strip;
    this.few = few;
    this.names = new TabNames();
    this.named = new Set(); // Those that have their name in the row,
    this.keys = null; // all of them as last drawn,
    this.tucks = false; // whether some are behind the count,
    this.takes = new Map(); // how much each took,
    this.lateAt = null; // and since when one waits for its name.
    this.nudged = null; // The one on its way to one side, as { key, px }.
  }
  // The row has no tabs.
  none() {
    this.keys = this.lateAt = null;
  }

  // The `pins` that stand small, how much each takes with its `gap`, what's after them, and those behind the count, or none of it where that
  // leaves the `others` too little: then they're tabs like the rest. Each pin is { key, on, more, want }, with what it has beside its tile
  // and how much it wants with its name. `others` is what each other tab wants, and `countPx` how wide the count of some is, both with the gap.
  share(pins, others, room, { gap, countPx = (_hidden) => 0 }, cx) {
    const opens = new Set(
        pins.filter(({ key, on }) => on || (this.strip.over && this.named.has(key))).map(({ key }) => key),
      ),
      named = this.isLate(pins, opens, cx) ? new Set([...this.named].filter((key) => opens.has(key))) : opens;
    this.named = new Set();
    if (!pins.length) this.takes = new Map();
    for (const key of this.names.sizes.keys()) if (!pins.some((one) => one.key === key)) this.names.sizes.delete(key);
    if (!pins.length) return null;
    const hidden = pins.length > this.few + 1 ? pins.filter(({ key }, i) => i >= this.few && !named.has(key)) : [],
      small = (one) => (hidden.includes(one) ? 0 : inSteps(ROW + (one.more ?? 0) + gap)),
      seam = (hidden.length ? countPx(hidden) : 0) + (others.length ? PINS_APART : 0),
      least = Math.min(sum(others), 2 * (NARROW + gap) + ROW),
      left = room - seam - least - sum(pins.map((one) => (named.has(one.key) ? 0 : small(one)))),
      each = left / Math.max(1, named.size);
    if (each < (named.size ? NARROW : 0)) {
      this.keys = null; // Nothing to glide from.
      this.takes = new Map();
      return null;
    }
    const had = this.strip.over ? this.takes : new Map(); // Nor does one get narrower under the pointer.
    const takes = pins.map((one) =>
      !one.on && named.has(one.key) && had.has(one.key)
        ? had.get(one.key) // Nor one you left any wider, whatever it's called by now.
        : named.has(one.key)
          ? Math.min(Math.max(inSteps(one.want), had.get(one.key) ?? 0), inSteps(Math.min(TAB_MOST, each) - gap))
          : small(one),
    );
    this.named = named;
    this.tucks = hidden.length > 0;
    this.takes = new Map(pins.map(({ key }, i) => [key, takes[i]]));
    return { takes, seam, hidden: hidden.map(({ key }) => key) };
  }
  // What opens is drawn at the same moment, which holds the window up for longer than the glide takes. So the names wait for that draw, and come
  // at once where nothing glides: in a first draw, with a tab just pinned, or with less motion.
  isLate(pins, opens, cx) {
    const now = pins.map(({ key }) => key),
      had = this.keys;
    this.keys = now;
    const comes = [...opens].filter((key) => !this.named.has(key));
    if (!comes.length || isStill() || !had?.length || comes.some((key) => !had.includes(key))) {
      this.lateAt = null;
      return false;
    }
    if (this.lateAt && Date.now() - this.lateAt >= NEXT) {
      this.lateAt = null;
      return false;
    }
    this.lateAt ??= Date.now();
    cx.timer.after(NEXT, (cx) => cx.notify());
    return true;
  }
  // Said now and then by a timer of the row's own.
  look(cx) {
    if (this.lateAt && Date.now() - this.lateAt > LATE_MS) cx.notify();
  }

  // The box of one in its place, `px` wide with the gap after it.
  sized(el, px) {
    return el.w(px).transition("width", isStill() ? HELD : SLIDE);
  }

  // A pinned one stays until it's unpinned, and says so to a press that would have closed it: a step to one side, one to the other, and back.
  nudge(key, cx, /** @type {number[]} */ [px, ...then] = [-2, 2, 0]) {
    if (isStill()) return;
    this.nudged = px ? { key, px } : null;
    this.strip.pressed();
    cx.notify();
    if (then.length) cx.timer.after(NUDGE.duration, (cx) => this.nudge(key, cx, then));
  }
  nudges(key, el) {
    return el
      .relative()
      .left(this.nudged?.key === key ? this.nudged.px : 0)
      .transition("left", NUDGE);
  }
}
