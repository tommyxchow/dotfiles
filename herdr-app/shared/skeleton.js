// What stands in for a page or a list while it's first read, the same everywhere: a bar for each line of words and a block
// for each button, as tall and in the same places as the real ones, so nothing moves when they come. Its ideas are from
// Skullet (github.com/lochie/skullet), which does this on the web.

import { checking } from "herdr";
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { isStill, NEXT } from "./motion.js";

// How long a wait shows nothing, so a quick one never flashes, and the least a skeleton stays once it's up.
export const SLOW = 400,
  LEAST = 300;
// It gives its place to the words in one crossfade.
export const OVER = { duration: 200, easing: "ease-out" },
  LATE = 100; // Herdr can start one late on a busy computer.
// One slow pulse for all of a page, there and back. It redraws the page as long as it runs, which is fine only because a
// skeleton is up for a moment.
export const PULSE = { from: 1, to: 0.7, period: 2400 }; // Any lower, and a dark theme shows nothing at its low point.
// Each row is this much fainter than the one over it, which leaves room for so many.
const FAINTER = 0.14;
export const ROWS = 7;

// A line of words `size` large in the room its line has. The bar is as tall as a capital, which sits in the middle of its line.
export const bar = (t, width, size, line) =>
  h_flex()
    .h(line)
    .min_w(0)
    .items_center()
    .child(
      div()
        .w(Math.round(width))
        .max_w_full()
        .h(Math.round(size * 0.73))
        .rounded(4)
        .bg(t.selected),
    );
export const block = (t, width, height, corner) => div().w(width).h(height).flex_none().rounded(corner).bg(t.selected);
export const fainter = (el, i) => el.opacity(Math.max(0, 1 - i * FAINTER));

// Where a page is between its first draw and its words. `bars` is how much of the skeleton shows, or null with none, and
// `words` how much of what's real.
export class Wait {
  bars = null;
  calm = false; // Whether the bars hold still, once they've been up for long.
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
    cx.notify();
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
    return div()
      .id(id)
      .relative()
      .child(this.real(div().id(`${id}-words`)).child(el))
      .children(this.layer(`${id}-bars`, skeleton));
  }
  layer(id, skeleton) {
    if (this.bars === null) return [];
    let drawn = null;
    try {
      drawn = skeleton();
    } catch {
      return []; // What it goes by was kept by another version of this. The words come either way.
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
