// The parts of a long page that are drawn only to learn how tall they are, in a view of their own. In the page's own draw each step of that
// drew all of the screen again as well: on a full PC that was over the 50ms Herdr allows, and what was cut off was asked for again at once
// (2026-12-28, a doc with 224 pictures).

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme } from "herdr";
import { dress } from "./look.js";
import { Motion } from "./motion.js";

// `draw(t, cx, motion)` gives the parts for now, none once all are measured, so the page's old ones aren't laid out again as it's back.
export class Unseen extends View {
  init({ draw, shows = null }) {
    this.parts = draw;
    this.motion = new Motion();
    this.motion.shows = shows;
  }
  render(cx) {
    return this.motion.drawing(cx, () =>
      v_flex()
        .w_full()
        .children(this.parts(dress(this.motion.on(theme(), cx)), cx, this.motion)),
    );
  }
}
// Where it is in the page: it takes no room there, and nothing of it is to be seen.
export const outOfSight = (el) =>
  div()
    .id("unseen")
    .absolute()
    .top(0)
    .left(0)
    .w_full()
    .h(0)
    .overflow_hidden()
    .child(div().absolute().top(0).left(0).w_full().child(el));
// What a part drawn there gets as its `cx`: what it starts, like reading a picture, is the page's (`onView` in row-views.js), and so is the draw
// that comes of it.
export const asPage = (onPage) => ({
  notify: () => onPage(() => {}),
  spawn: (task) => onPage((cx) => void cx.spawn(task), { quiet: true }),
  timer: { after: (ms, then) => onPage((cx) => void cx.timer.after(ms, then), { quiet: true }) },
});
