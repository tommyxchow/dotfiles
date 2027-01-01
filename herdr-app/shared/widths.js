import { FRAME } from "./folded.js";

// The width of a page whose draw is long. The first change counts at once, like a fold of the sidebar. In a drag, where one
// comes right after another, the page keeps the width it was drawn for and moves along with the edge, and takes the last one
// once the edge holds still, or with any draw it makes anyway, like the one Herdr asks for as the edge is let go.
const STILL = 200;
export class Widths {
  constructor() {
    this.at = 0;
    this.next = this.draw = null;
    this.waits = false;
  }
  // `take()` notes the new width, and `draw(cx, drawn)` asks for the draw that shows it, and does what no draw may. `drawn` is
  // when one came by itself meanwhile.
  change(cx, take, draw) {
    const follows = Date.now() - this.at < STILL;
    this.at = Date.now();
    if (!follows) {
      this.next = null;
      take();
      draw(cx);
      return;
    }
    this.next = take;
    this.draw = draw;
    if (this.waits) return;
    this.waits = true;
    const look = (cx) => {
      const left = this.at + STILL - Date.now();
      if (this.next && left > 0 && left <= STILL) {
        cx.timer.after(left, look);
        return;
      }
      this.waits = false;
      const drawn = !this.next;
      this.now();
      this.draw(cx, drawn);
    };
    cx.timer.after(STILL, look);
  }
  // For the start of each draw.
  now() {
    const take = this.next;
    this.next = null;
    take?.();
  }
}

// How wide a page that was `width` is with the sidebar gone from `was` to `now`, in a window this wide. Herdr says so only after it has drawn the
// page once, so that picture had it in its new place and laid out for the old width, and the next one moved all of it: on Home by 208 px (2027-01-01).
// Only for one that fills the window beside the sidebar: where two panes share it, each waits for its own. And only for a press, which changes far
// more than the few px allowed for here: a small drag that Herdr has already said looks the same as the room beside the page.
export function widthBeside(width, { was, now, window }) {
  const past = window - was - width;
  return width > 0 && was !== now && past >= -1 && past <= FRAME + 1 ? width + was - now : width;
}
