// The pinned tabs at the start of a row, for the window's tabs and the open docs alike: each a small tile (pin-tile.js) that stands before what
// goes sideways, and only the open one has its name too. How much room each takes, when a name comes, and how one says that it stays.

import { isStill, sprung } from "./motion.js";
import { PINS_APART, PIN_TILE, ROW } from "./look.js";
import { NARROW, TAB_MOST, inSteps } from "./tab-strip.js";
import { OPENS, OPEN_MS } from "./tab-drag.js";
import { TabNames } from "./tab-name.js";

// What's clear around a tile in its tab, and what's between them and the other tabs, among the places a tab can be dragged to.
export const TILED = (ROW - PIN_TILE) / 2,
  SEAM = "pins|tabs";
/** @type {Transition} */
export const NUDGE = { duration: 60, easing: "ease-out" };
// The words of one fade in as its room opens, and out a little quicker as it closes.
/** @type {Transition} */
const COMES = { duration: 120, delay: 50, easing: "ease-out" },
  /** @type {Transition} */
  GOES = { duration: 90, easing: "ease-out" };
// When the window keeps up again: this many timers of TICK ms in a row that came within ON_TIME, or MOST ms after the press.
const TICK = 16,
  ON_TIME = 40,
  IN_A_ROW = 2,
  MOST = 350;
// A name that hasn't come by now has lost its timer.
const LATE_MS = 600;
const sum = (list) => list.reduce((some, one) => some + one, 0);

export class SmallPins {
  // `few` is how many show before the rest go behind a count, which comes from one more than that and the count on.
  constructor(strip, few = Infinity, { most = MOST, calm = IN_A_ROW } = {}) {
    this.most = most; // How long a change of names waits for the draw under the row at the most,
    this.calm = calm; // and after how many timers on time that counts as done.
    this.strip = strip;
    this.few = few;
    this.names = new TabNames();
    this.named = new Set(); // Those that have their name in the row,
    this.keys = null; // all of them as last drawn,
    this.tucks = false; // whether some are behind the count,
    this.takes = new Map(); // how much each took,
    this.words = new Map(); // how much those take that have their words drawn, also while they wait to come or are on their way out,
    this.lateAt = null; // since when a change of names waits,
    this.keepsUp = false; // and whether the window keeps up since.
    this.leads = false; // Whether the row goes ahead of the page (tab-ahead.js), so there's no draw to wait for.
    this.movedAt = 0; // When the last one began to open or close.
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
    // From one pinned tab to another, one name goes as the other comes, in one move, so what's after them hardly does. With another tab opened, what
    // closes up here would take that one out from under the pointer, so it waits until that's off the row.
    const isOnPin = pins.some(({ on }) => on),
      opens = new Set(
        pins.filter(({ key, on }) => on || (!isOnPin && this.strip.over && this.named.has(key))).map(({ key }) => key),
      ),
      had = this.named,
      isLate = this.isLate(pins, opens, cx),
      named = isLate ? new Set(pins.map(({ key }) => key).filter((key) => had.has(key))) : opens;
    this.named = new Set();
    if (!pins.length) this.takes = new Map();
    for (const key of this.words.keys()) if (!pins.some((one) => one.key === key)) this.words.delete(key);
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
    const before = this.strip.over || isLate ? this.takes : new Map(), // Nor does one get narrower under the pointer.
      open = (one, least = 0) => Math.min(Math.max(inSteps(one.want), least), inSteps(Math.min(TAB_MOST, each) - gap));
    const takes = pins.map((one) =>
      !one.on && named.has(one.key) && before.has(one.key)
        ? before.get(one.key) // Nor one you left any wider, whatever it's called by now.
        : named.has(one.key)
          ? open(one, before.get(one.key))
          : small(one),
    );
    // Herdr fades only what it drew before, so what's about to come is drawn unseen, as wide as it will be.
    pins.forEach((one, i) => {
      if (named.has(one.key)) this.words.set(one.key, takes[i]);
      else if (opens.has(one.key)) this.words.set(one.key, open(one));
      else if (!had.has(one.key)) this.words.delete(one.key);
    });
    if (had.size !== named.size || [...named].some((key) => !had.has(key))) {
      // What stands at the end of the row goes along, and once more as it's there, for what's out of sight by then.
      this.movedAt = Date.now();
      cx.timer.after(OPEN_MS, (cx) => cx.notify());
    }
    this.named = named;
    this.tucks = hidden.length > 0;
    this.takes = new Map(pins.map(({ key }, i) => [key, takes[i]]));
    return { takes, seam, hidden: hidden.map(({ key }) => key) };
  }
  // What opens is drawn at the same moment, and a long doc goes on with that for a few hundred ms. A glide in the middle of it is three pictures
  // and two holes, so the names wait until the window keeps up again. They change at once where nothing glides: in a first draw, with a tab just
  // pinned, or with less motion.
  isLate(pins, opens, cx) {
    const now = pins.map(({ key }) => key),
      had = this.keys;
    this.keys = now;
    const isSame = now.every((key) => this.named.has(key) === opens.has(key)),
      isNew = !had?.length || [...opens].some((key) => !had.includes(key));
    if (
      isSame ||
      isNew ||
      isStill() ||
      this.leads ||
      (this.lateAt && (this.keepsUp || Date.now() - this.lateAt >= this.most))
    ) {
      this.lateAt = null;
      return false;
    }
    if (!this.lateAt) {
      this.lateAt = Date.now();
      this.keepsUp = false;
      this.watch(cx);
    }
    return true;
  }
  watch(cx, asked = Date.now(), onTime = 0) {
    cx.timer.after(TICK, (cx) => {
      if (!this.lateAt) return;
      const now = Date.now();
      onTime = now - asked <= ON_TIME ? onTime + 1 : 0;
      this.keepsUp = onTime >= this.calm || now - this.lateAt >= this.most;
      if (this.keepsUp) cx.notify();
      else this.watch(cx, now, onTime);
    });
  }
  // Said now and then by a timer of the row's own.
  look(cx) {
    if (this.lateAt && Date.now() - this.lateAt > LATE_MS) cx.notify();
  }

  get isMoving() {
    return Date.now() - this.movedAt < OPEN_MS && !isStill();
  }
  // What the strip shows of its tabs, which changes with them where the row goes sideways.
  strips(el, glides = false) {
    return sprung(el, this.isMoving || glides ? OPENS : null, "width");
  }

  // The box of one in its place, `px` wide with the gap after it.
  sized(el, px) {
    return sprung(el.w(px), OPENS, "width");
  }
  // What's beside its tile, `px` wide from the start, so the tab's edge only uncovers it and nothing in it moves or is cut anew on the way.
  beside(el, key, px) {
    const here = this.named.has(key);
    return el
      .id(`beside-${key}`)
      .flex_none()
      .items_center()
      .w(Math.max(0, px))
      .opacity(here ? 1 : 0)
      .transition("opacity", here ? COMES : GOES);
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
