// What stands in for a page or a list while it's first read, the same everywhere: a bar for each line of words and a block
// for each button, as tall and in the same places as the real ones, so nothing moves when they come. Its ideas are from
// Skullet (github.com/lochie/skullet), which does this on the web.

import { checking, settings } from "herdr";
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { isStill, NEXT } from "./motion.js";

// How long a wait shows nothing, so a quick one never flashes, and the least a skeleton stays once it's up.
export const SLOW = 400,
  LEAST = 300;
// It gives its place to the words in one crossfade. On the same clock each bar goes to the length of its own words, where the page says how
// long those are, and a box that turns out another size goes to that.
/** @type {Transition} */
export const OVER = { duration: 200, easing: "ease-out" },
  LATE = 100; // Herdr can start one late on a busy computer.
// One slow pulse for all of a page, there and back. It redraws the page as long as it runs, which is fine only because a
// skeleton is up for a moment.
export const PULSE = { from: 1, to: 0.7, period: 2400 }; // Any lower, and a dark theme shows nothing at its low point.
// Each row is this much fainter than the one over it, which leaves room for so many.
const FAINTER = 0.14;
export const ROWS = 7;

// Which layer's bars are being drawn. Each gets a name by its turn there, since Herdr eases only what has one, so a skeleton draws the same
// bars in the same order while its words come as it did before.
let layer = null;
const eased = (el) => (layer ? el.id(`${layer.id}-${layer.n++}`).transition("width", OVER) : el);
// Room before a bar, which goes to another size as a bar does.
export const space = (px) => eased(div().flex_none()).w(px);

// A line of words `size` large in the room its line has. The bar is as tall as a capital, which sits in the middle of its line.
export const bar = (t, width, size, line) =>
  h_flex()
    .h(line)
    .min_w(0)
    .items_center()
    .child(
      eased(div())
        .w(Math.round(width))
        .max_w_full()
        .h(Math.round(size * 0.73))
        .rounded(Math.ceil((size * 0.73) / 2)) // Round ends, whatever the size of the words.
        .bg(t.selected),
    );
export const block = (t, width, height, corner) => div().w(width).h(height).flex_none().rounded(corner).bg(t.selected);
export const fainter = (el, i) => el.opacity(Math.max(0, 1 - i * FAINTER));

// Where a page is between its first draw and its words. `bars` is how much of the skeleton shows, or null with none, and
// `words` how much of what's real.
export class Wait {
  bars = null;
  calm = false; // Whether the bars hold still, once they've been up for long.
  shown = () => true; // Whether what it's on is up, from who made it. Nothing is drawn for it where it isn't.
  rooms = new Map(); // By box: how tall what's in it is, and was while it waited.
  // Once, as the page starts. `waits` says whether it still does.
  start(cx, waits) {
    if (checking()) return; // Herdr's check takes a timer still going at its end for a fault.
    cx.timer.after(SLOW, (cx) => {
      if (!waits()) return;
      this.from = Date.now();
      this.turn(0, cx);
      cx.timer.after(NEXT, (cx) => this.bars === 0 && !this.over && this.turn(1, cx));
    });
  }
  turn(bars, cx) {
    this.bars = bars;
    if (this.shown()) cx.notify();
  }
  // Each draw says whether what's real is there, or why it can't be.
  look(here, cx) {
    if (!here || this.bars === null || this.ends) return;
    this.ends = true;
    // The words are drawn a moment unseen, since Herdr fades only what was there the draw before.
    cx.timer.after(Math.max(NEXT, this.from + LEAST - Date.now()), (cx) => {
      this.over = true;
      this.turn(0, cx);
      cx.timer.after(OVER.duration + LATE, (cx) => this.turn(null, cx));
    });
  }
  get words() {
    return this.bars === null || this.over ? 1 : 0;
  }
  // `el` is all that waits, and `skeleton` draws what's over it meanwhile.
  real(el) {
    return el.opacity(this.words).transition("opacity", OVER);
  }
  // One piece of a page or a card, with `skeleton()` over the place it takes. `el` keeps its size meanwhile, empty or not.
  around(id, el, skeleton) {
    return this.box(id, div().id(id).relative())
      .child(this.measured(id, this.real(div().id(`${id}-words`)).flex_none()).child(el))
      .children(this.layer(`${id}-bars`, skeleton));
  }
  // `el` is as tall as it was while it waited until the words show, and goes to `px` as they do: how tall what's `measured` in it is, unless the
  // page says.
  box(id, el, px = this.rooms.get(id)?.now) {
    const room = this.rooms.get(id) ?? {};
    if (!this.ends) this.rooms.set(id, { ...room, had: px });
    if (this.bars === null) return el;
    if (!isStill()) el.transition("height", OVER); // Since the bars came up, as Herdr eases only what had one before the change.
    if (!this.ends || room.had === undefined || (this.over && px === undefined)) return el;
    return el.overflow_hidden().h(this.over ? px : room.had);
  }
  measured(id, el) {
    return el.on_size_change((size) => {
      this.rooms.set(id, { ...this.rooms.get(id), now: size.height / (settings()?.zoom ?? 1) });
    });
  }
  // `skeleton` is told whether the words are coming, when it can say how long those are.
  layer(id, skeleton) {
    if (this.bars === null) return [];
    let drawn = null;
    layer = isStill() ? null : { id, n: 0 };
    try {
      drawn = skeleton(Boolean(this.over));
    } catch {
      return []; // What it goes by was kept by another version of this. The words come either way.
    } finally {
      layer = null;
    }
    return [
      div()
        .id(id)
        .absolute()
        .inset_0()
        .overflow_hidden()
        .opacity(this.bars)
        .transition("opacity", OVER)
        .child(
          div()
            .id(`${id}-pulse`)
            .size_full()
            .when(!isStill() && !this.calm, (e) => e.loop("opacity", PULSE))
            .child(drawn),
        ),
    ];
  }
}
