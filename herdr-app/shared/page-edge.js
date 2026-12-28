// The top edge of a page that's scrolled.

import { View, div } from "gpui-kit";
import { v_virtual_list } from "gpui-base";
import { theme } from "herdr";
import { dress } from "./look.js";
import { at as part, box, down, solid } from "./shapes.js";

export const HEAD = 32; // How tall the row over a page is (page-bar.js).
// It melts into the row over it, with no line between them, since one there read as a border: the last few px of it come up out of the
// row's color, short, so a small label just under the row is never faded whole. Herdr has no blur, so the row can't be glass.
export const MELTS = 8;
// A short cut through a solid fill. Set to false for a plain cut everywhere.
const LINE = true;
/** @returns {`#${string}` | null} */
export const cut = (t) => (LINE ? `#${t.foreground.slice(1, 7)}2e` : null);
/** @type {Transition} */
const MELT = { duration: 120, easing: "ease-out" };
// A view of its own, so a page that's scrolled on or back isn't drawn for it. `own` is { down(), width }, and it's there from the start, so it can fade in.
export class PageEdge extends View {
  init({ own }) {
    this.own = own;
  }
  render() {
    return pageEdge(dress(theme()), this.own.down(), this.own.width, this.own.crossing);
  }
}
export const pageEdge = (t, on, wide, crossing = () => null) =>
  div()
    .id("page-edge")
    .absolute()
    .top(0)
    .left(0)
    .right(0)
    .h(MELTS)
    .opacity(on ? 1 : 0)
    .transition("opacity", MELT)
    // Like the scroll bar, read the position after layout, including a drag of the thumb.
    .child(
      v_virtual_list(
        "page-edge-at",
        1,
        1,
        () => "cut",
        () => {
          const span = on && crossing(),
            line = cut(t);
          return [
            div()
              .relative()
              .h(1)
              .children(
                span
                  ? line
                    ? [div().id("page-cut").absolute().left(span.left).top(0).w(span.wide).h(1).bg(line)]
                    : []
                  : [solid(box(0, 0, wide, MELTS, 0), down(t.background, part(t.background, 0)))],
              ),
          ];
        },
      ).size_full(),
    );
