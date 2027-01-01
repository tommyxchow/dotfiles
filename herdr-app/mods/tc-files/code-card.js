// The card that comes up at a line of the code you're reading: who wrote it, or what a name stands for. It looks like the cards that open on a
// row (shared/hover-card.js), and starts where the code does, so the line numbers stay in sight. It goes as soon as the code moves.

import { div } from "gpui-kit";
import { v_flex, ScrollHandle } from "gpui-base";
import { BAR_ROOM, scrollBar } from "./shared/scroll-bar.js";
import { settings } from "herdr";
import { LINE_TALL, TEXT, lookOf, raised, distance } from "./shared/look.js";
import { GONE_MS, NEXT, pop } from "./shared/motion.js";
import { slideFrom } from "./shared/place.js";
import { copiesPlainly } from "./shared/pretty.js";

const WIDTH = 360,
  OFF = 4, // From its line, as a card is from its row.
  CLEAR = 8, // And from the edges of the code.
  PAD = 14,
  RISE = 6,
  LEAST = 240; // With less than this past the numbers, it lies over them.

// How wide one is, and how much of that its words have.
export const EDGES = 2 * (PAD + 1);
const widthIn = (view, wanted) => {
  const room = view.width - CLEAR;
  return Math.min(wanted, room - (room - view.codeLeft < LEAST ? CLEAR : view.codeLeft));
};
export const wordsIn = (view, wanted) => widthIn(view, wanted) - EDGES;

export class CodeCard {
  now = null;
  nth = 0;
  scroll = ScrollHandle.new();

  // `line` is where it belongs, from 0, `at` the letter in it when it's about one row of that, `across` how many letters in it starts, `draw(t)` what it says and `lit` whether its line is.
  open({ line, at = null, across = 0, width = WIDTH, lit = false, draw }, cx) {
    this.scroll.scroll_to_item(0);
    this.now = { nth: ++this.nth, line, at, across, width, lit, draw, tall: null, side: null, up: false };
    cx.notify();
  }
  close(cx) {
    const { now } = this;
    if (!now || now.goes) return;
    now.goes = true;
    now.up = false;
    cx.timer.after(GONE_MS, (cx) => {
      if (this.now !== now) return;
      this.now = null;
      cx.notify();
    });
    cx.notify();
  }
  get isUp() {
    return Boolean(this.now && !this.now.goes);
  }

  // Whether a point in the code is on it.
  holds({ x, y }) {
    const box = this.isUp && this.now.box;
    return Boolean(box && x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.tall);
  }

  // Over `view` (code-view.js), which has the line's place.
  draw(t, view) {
    const { now } = this;
    if (!now || !view.layout) return [];
    const { top, foot: end } = view.boxOf(now.line, now.at),
      // What stands under the line stays in sight.
      foot = end === view.boxOf(now.line).foot ? end + view.underOf(now.line) : end,
      under = view.height - foot - OFF - CLEAR,
      over = top - OFF - CLEAR;
    if (now.tall !== null) now.side ??= now.tall <= under || under >= over ? "under" : "over";
    const isOver = now.side === "over",
      room = view.width - CLEAR,
      start = view.codeLeft + now.across * view.letter,
      width = widthIn(view, now.width),
      left = Math.round(Math.max(CLEAR, Math.min(start, room - width)));
    const tall = Math.min(now.tall ?? 0, Math.max(80, isOver ? over : under));
    now.box = { left, width, tall, top: isOver ? top - OFF - tall : foot + OFF };
    return [
      div()
        .absolute()
        .left(left)
        .w(width)
        .map((el) =>
          isOver ? el.bottom(view.height - top + OFF + (view.furthest() > 0 ? BAR_ROOM : 0)) : el.top(foot + OFF),
        )
        .child(
          pop(v_flex(), now.up, slideFrom(isOver ? "above" : "below", RISE))
            .id(`code-card-${now.nth}`) // Each its own, or Herdr has no size to tell of one as tall as the last.
            .track_scroll(this.scroll)
            .max_h(Math.max(80, isOver ? over : under))
            .overflow_y_scroll()
            .cursor_default()
            .map(copiesPlainly)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_scroll_wheel((_e, cx) => cx.stop_propagation())
            .px(PAD)
            .py(distance.next)
            .rounded(lookOf(t).box)
            .border_1()
            .border_color(lookOf(t).rim)
            .bg(t.popover)
            .map(raised.menu)
            .text_size(TEXT)
            .line_height(LINE_TALL)
            .text_color(t.foreground)
            .on_size_change((size, cx) => this.sized(now, size.height, cx))
            .child(now.draw(t)),
        )
        .children(scrollBar(t, `code-card-${now.nth}`, this.scroll, { stays: true })),
    ];
  }
  // Its side is known only now, and Herdr fades what was there the draw before.
  sized(now, tall, cx) {
    if (this.now !== now || now.goes) return;
    now.tall = tall / (settings().zoom ?? 1);
    if (now.up || now.comes) return;
    now.comes = true;
    cx.notify();
    cx.timer.after(NEXT, (cx) => {
      if (this.now !== now || now.goes) return;
      now.up = true;
      cx.notify();
    });
  }
}
