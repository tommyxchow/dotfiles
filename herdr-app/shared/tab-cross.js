// The × at the end of a window tab or an open doc. A short name keeps a little extra room from the start.
// On a longer one the × can borrow its last letters. A mark already has all the room it needs.
import { firstLetters, namePx } from "./tab-name.js";

export const shortName = (name) => name.length <= 10 || firstLetters(name, 10) === name;
export const spareForCross = (name) => (shortName(name) ? 11 : 0);

// The name has `most` at rest and gives up `borrow` under the pointer. Keep at least two letters
// beside a × on a closed tab, and don't cut a short name just to show it.
export function besideCross(name, most, borrow, open, size) {
  const least = most - borrow;
  const keep = shortName(name) && borrow ? name : open ? "" : firstLetters(name, 2);
  const canClose = least >= (keep ? namePx(keep, size) : 0);
  return { least: canClose ? least : most, canClose };
}

// Herdr gives the inner control the press first. Leave both events to the tab if the button
// wasn't in sight for 200ms when the press began, even if it was by the time the user let go.
export class TabCross {
  seen = new Map();
  next = null;
  down = null;

  show(id, over, allowed) {
    const shown = allowed && (over || this.next === id);
    if (!shown) this.seen.delete(id);
    else if (!this.seen.has(id)) this.seen.set(id, Date.now());
    return shown;
  }

  // Herdr doesn't announce hover on the tab that slides under a still pointer.
  replaced(id, next) {
    if (this.seen.delete(id)) this.next = next || null;
  }

  moved(cx) {
    if (this.next === null) return;
    this.next = null;
    cx.notify();
  }

  button(id, el, press, click) {
    return el
      .on_mouse_down("left", (e, cx) => {
        this.down = null;
        const since = this.seen.get(id);
        if (since === undefined || Date.now() - since < 200) return;
        this.down = { id, since };
        press(e, cx);
      })
      .on_click((e, cx) => {
        const down = this.down;
        this.down = null;
        if (down?.id !== id) return;
        cx.stop_propagation();
        if (this.seen.get(id) === down.since) click(e, cx);
      });
  }
}
