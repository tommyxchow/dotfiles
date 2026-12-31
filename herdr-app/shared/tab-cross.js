// The × of a window tab or an open doc, at the tab's right end. A tab ends as far after its name as it starts before its picture, and under the
// pointer the name gives up its end. Only a name of a few letters has nothing to give, so its tab has that room at rest too.
import { firstLetters, namePx } from "./tab-name.js";

// What the name leaves from the tab's end: the drawn × is as far from the letters as from that end, about 11px either way.
export const CROSS_ROOM = 30;
// What a name keeps beside it: "Home" whole, or of a longer one two plain letters and the three that fade.
const KEEPS = 40;

// The room a name wants to be whole at rest, with `end` after it, on a tab that has a ×.
export const besideName = (name, end, size) => {
  const all = namePx(name, size);
  return Math.max(all, Math.min(all, KEEPS) + CROSS_ROOM - end);
};
// Whether a tab has its ×, and what its name has beside it. `most` is the name's room at rest and `end` what's after that. With less room than
// it wants, as in a full row or where a narrower tab just closed, a name keeps two letters, or none if it's open.
export function besideCross(name, most, end, open, size) {
  const least = Math.min(most, most + end - CROSS_ROOM);
  return least >= (open ? 0 : namePx(firstLetters(name, 2), size))
    ? { least, cross: true }
    : { least: most, cross: false };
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
