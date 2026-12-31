// The × of a window tab or an open doc. Nothing is kept free for it: a tab ends as far after its name as it starts before its picture, and
// under the pointer the name gives up its end. A name too short for that stays whole, and its × sits on the tab's corner.
import { firstLetters, namePx } from "./tab-name.js";

// What the name leaves from the tab's end: the drawn × is as far from the letters as from that end, about 11px either way.
export const CROSS_ROOM = 30;
// The × on a corner: how large it is, and how far it reaches past the tab, which keeps it off the name's last letter.
export const BADGE = 16,
  ON_CORNER = { top: -4, right: -7 };

// Where the × of a tab goes, with the room the name has beside it. `most` is its room at rest and `end` what's after that. A name that's whole
// there keeps most of itself beside its ×, or all of it with the × on the corner. One cut already keeps two letters, or none if it's open.
export function besideCross(name, most, end, open, size) {
  const least = Math.min(most, most + end - CROSS_ROOM),
    all = namePx(name, size);
  if (all <= most) return least >= all * 0.6 ? { least, cross: "end" } : { least: most, cross: "corner" };
  return least >= (open ? 0 : namePx(firstLetters(name, 2), size))
    ? { least, cross: "end" }
    : { least: most, cross: null };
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
