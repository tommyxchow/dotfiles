// For a place that waits again and again, like a folder's list or the file that's open: nothing for a moment, then bars where its rows will
// be, then the rows in one crossfade (skeleton.js). A place that waits once, as its page starts, takes a `Wait` of its own.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ICON, ROW, TEXT } from "./look.js";
import { ROWS, Wait, bar, block, fainter } from "./skeleton.js";

const UNSEEN = 1000; // A busy computer draws them well within this.
export class Waits {
  wait = null;
  waiting = false;
  seen = false; // Whether the bars that are up were ever drawn.
  // Each draw says whether it still waits, before it asks for `fade`, `bars` or `over`. One that's asked for its look alone has no `cx`, and starts nothing.
  look(waiting, cx) {
    this.waiting = waiting;
    if (!cx) return this;
    // Bars that came up while this place was off screen are none that anyone saw, so what's here now doesn't start with them.
    if (this.wait?.from && !this.seen) {
      if (Date.now() - this.wait.from > UNSEEN) this.wait = null;
      else this.seen = true;
    }
    if (waiting && (!this.wait || this.wait.ends)) {
      const wait = (this.wait = new Wait());
      this.seen = false;
      wait.start(cx, () => this.waiting && this.wait === wait);
    } else if (!waiting && this.wait) {
      this.wait.look(true, cx);
      if (this.wait.bars === null) this.wait = null;
    }
    return this;
  }
  // The same in a box with a size of its own: what waits goes through `fade`, and the bars are the box's last child.
  fade(el) {
    return this.wait && this.wait.bars !== null ? this.wait.real(el) : el;
  }
  bars(id, skeleton) {
    return this.wait ? this.wait.layer(`${id}-bars`, skeleton) : [];
  }
  // `el` fills what's left of a column, with `skeleton()` over it for as long as that shows.
  over(id, el, skeleton) {
    const { wait } = this;
    if (!wait || wait.bars === null) return el;
    const fills = (one) => one.flex_1().min_h(0);
    return v_flex()
      .map(fills)
      .id(id)
      .relative()
      .child(wait.real(v_flex().id(`${id}-words`).map(fills)).child(el))
      .children(wait.layer(`${id}-bars`, skeleton));
  }
}

// Rows of a list `pad` from its edge, each with its `icon` `left` of that, its name, and `end` px of something at its right.
const NAMES = [148, 104, 176, 92, 132, 118, 160];
export const rowBars = (t, { pad = 6, left = 8, gap = 6, icon = ICON, end = 0, rows = ROWS, tall = ROW } = {}) =>
  v_flex()
    .p(pad)
    .children(
      Array.from({ length: rows }, (_, i) =>
        fainter(h_flex(), i)
          .h(tall)
          .flex_none()
          .px(left)
          .gap(gap)
          .items_center()
          .children(icon ? [block(t, icon, icon, 4)] : [])
          .child(
            div()
              .flex_1()
              .min_w(0)
              .child(bar(t, NAMES[i % NAMES.length], TEXT, tall)),
          )
          .children(end ? [bar(t, end, TEXT, tall).flex_none()] : []),
      ),
    );

// Lines of code, each `line` tall and `left` in, stepping in and out as code does. Their numbers end `numbers` in.
const LINES = [
  [0, 220],
  [0, 300],
  [2, 260],
  [2, 180],
  [4, 240],
  [2, 90],
  [0, 40],
];
export const codeBars = (t, { left, numbers = 0, line, size, top = 0 }) =>
  v_flex()
    .pt(top)
    .children(
      LINES.map(([steps, wide], i) =>
        fainter(h_flex(), i)
          .h(line)
          .flex_none()
          .children(
            numbers
              ? [
                  h_flex()
                    .w(numbers)
                    .flex_none()
                    .justify_end()
                    .child(bar(t, 10, size, line)),
                ]
              : [],
          )
          .pl(numbers ? 0 : left + steps * size * 0.6)
          .child(
            div()
              .pl(numbers ? left - numbers + steps * size * 0.6 : 0)
              .child(bar(t, wide, size, line)),
          ),
      ),
    );

// A page of words in its `column`, `left` in: its title, and a paragraph or two.
const PARTS = [0.96, 1, 0.62, 0, 0.98, 0.93, 1, 0.4];
export const pageBars = (t, { column, left }) =>
  v_flex()
    .pl(left)
    .pt(32)
    .child(bar(t, column * 0.6, 28, 34))
    .child(div().h(14))
    .children(
      PARTS.map((part, i) => (part ? fainter(div(), i * 0.8).child(bar(t, column * part, 16, 26)) : div().h(16))),
    );
