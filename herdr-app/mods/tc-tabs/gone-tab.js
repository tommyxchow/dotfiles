// The tab that just closed. Herdr drops one at once, so what it looked like and where it stood is kept from the last draw, and it fades there while
// the next one comes over it. It moves along with the others' own slide (shared/tab-drag.js), so it takes no draw of its own, hears nothing, and
// is gone with that slide. Where nothing slides, as with less motion asked for, it's gone at once.

import { div } from "gpui-kit";
import { HELD, GONE, sprung } from "./shared/motion.js";

export class GoneTab {
  constructor(drag) {
    this.drag = drag;
    this.space = null;
    this.was = new Map(); // Each tab in sight as last drawn, by its id: { left, wide, before, draws }.
    this.one = null; // The one that's going: { id, left, wide, to, slides, draws }.
  }

  // Said on every draw, once the row is laid out. `seen` has the tabs in sight in order, each { id, draws }, `lives(id)` says whether one is open
  // somewhere still, and `from` is where the strip starts among all tabs.
  drawn(space, seen, lives, from) {
    const { drag, was } = this,
      left = space === this.space ? [...was].filter(([id]) => !drag.widths.has(id)) : [];
    if (left.length === 1 && drag.slides && !lives(left[0][0])) {
      const [[id, one]] = left,
        before = one.before.findLast((id) => drag.widths.has(id)),
        // Up against the one before it, which can take another width meanwhile.
        to = before === undefined ? 0 : drag.drawnAt.get(before) + drag.widths.get(before) - from;
      this.one = { ...one, id, to, slides: drag.slides };
    } else if (this.one && (this.one.slides !== drag.slides || !drag.isMoving)) this.one = null;
    this.space = space;
    const ids = seen.map(({ id }) => id);
    this.was = new Map(
      seen.map(({ id, draws }, i) => [
        id,
        { left: drag.drawnAt.get(id) - from, wide: drag.widths.get(id), before: ids.slice(0, i), draws },
      ]),
    );
  }

  // It goes first in the strip, so the others are over it. Its edge closes on it just as fast as the next one comes, and no two names overlap.
  draw() {
    const { one } = this;
    if (!one) return [];
    const { home, spring } = one.slides,
      move = home ? spring : null;
    return [
      div()
        .id(`tab-gone-${one.id}`)
        .absolute()
        .bottom(0)
        .overflow_hidden()
        .left(home ? one.to : one.left)
        .w(home ? 0 : one.wide)
        .opacity(home ? 0 : 1)
        .map((el) => sprung(el, move, "left", "width"))
        .transition("opacity", home ? GONE : HELD)
        .child(one.draws()),
    ];
  }
}
