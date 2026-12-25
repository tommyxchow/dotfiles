// The top edge of a page that's scrolled.

import { View, div } from "gpui-kit";
import { theme } from "herdr";
import { dress } from "./look.js";
import { at as part, box, down, solid } from "./shapes.js";

export const HEAD = 32; // How tall the row over a page is (page-bar.js).
// It melts into the row over it, with no line between them, since one there read as a border: the last few px of it come up out of the
// row's color, short, so a small label just under the row is never faded whole. Herdr has no blur, so the row can't be glass.
export const MELTS = 8;
/** @type {Transition} */
const MELT = { duration: 120, easing: "ease-out" };
// A view of its own, so a page that's scrolled on or back isn't drawn for it. `own` is { down(), width }, and it's there from the start, so it can fade in.
export class PageEdge extends View {
  init({ own }) {
    this.own = own;
  }
  render() {
    return pageEdge(dress(theme()), this.own.down(), this.own.width);
  }
}
export const pageEdge = (t, on, wide) =>
  div()
    .id("page-edge")
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .h(MELTS)
    .opacity(on ? 1 : 0)
    .transition("opacity", MELT)
    .child(solid(box(0, 0, wide, MELTS, 0), down(t.background, part(t.background, 0))));
