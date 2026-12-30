// A search that's wanted only now and then: its icon, until that's pressed or its key is, and then the box, which opens to the
// left from the icon's own spot over what's beside it, so nothing on the page moves. It stays open while it has the keyboard
// or words in it, and one left empty is the icon again.

import { div } from "gpui-kit";
import { iconButton } from "./buttons.js";
import { field } from "./field.js";
import { ICON, ROW } from "./look.js";
import { isStill } from "./motion.js";

/** @type {Transition} */
const OPENS = { duration: 160, easing: "ease-out" };
const LOOK_MS = 500; // How often it looks whether this window is back in front.
const isAway = () => globalThis.window?.is_window_active?.() === false;

// The page that has it keeps its InputState, whether that has the keyboard and what's typed, as for any box, and tells it of `left`.
export class FoldField {
  constructor(input) {
    this.input = input;
    this.asked = false; // Pressed, and the keyboard is still on its way.
  }
  isOpen(focused, words) {
    return this.asked || focused || words !== "";
  }
  open(cx) {
    this.asked = true;
    this.input.focus();
    cx.notify();
  }
  // As the box loses the keyboard. Another program in front takes it only until this window is back, so that folds nothing yet.
  // Nothing says so when the window comes back by a press beside the box. So it looks, and gives the box one more look's
  // time to have the keyboard again.
  left(cx) {
    this.asked = isAway();
    const look = (back) => (cx) => {
      if (!this.asked) return;
      const now = !isAway();
      this.asked = !(back && now);
      if (this.asked) cx.timer.after(LOOK_MS, look(now));
      else cx.notify();
    };
    if (this.asked) cx.timer.after(LOOK_MS, look(false));
  }
  // What was typed before a reload goes on in it (keep-typing.js). One with nothing typed yet had only the keyboard, which a box
  // that isn't drawn can't have.
  goOn(keeps, typed, says) {
    this.asked = keeps.has(typed);
    keeps.give(typed, this.input, says, () => {
      this.asked = false;
    });
  }
  // Folds it, once the page has emptied it. The page takes the keyboard itself.
  shut() {
    this.asked = false;
    this.input.blur();
  }
  // It takes the room of an icon, whatever is up, and `wide` is how far the box opens. `tip` names the icon, and `note` and
  // `clear` are as for field.
  draw(t, id, { wide, focused, words, tip, note, clear }) {
    const open = this.isOpen(focused, words);
    return div()
      .relative()
      .size(ROW)
      .flex_none()
      .child(
        div()
          .id(`${id}-fold`)
          .absolute()
          .top(0)
          .right(0)
          .h(ROW)
          .w(open ? wide : ROW)
          .when(!isStill(), (e) => e.transition("width", open ? OPENS : { duration: 1 }))
          .child(
            open
              ? field(t, id, this.input, focused, { note, clear, folds: true })
              : iconButton(`${id}-open`, "mods/tc-docs/search.svg", true, t, (cx) => this.open(cx), tip)
                  // Its glyph ends where the lines under it do. It's held to that side, since the box is still wide for a moment as it folds,
                  // and from the left the icon showed at the box's far end and jumped back.
                  .absolute()
                  .top(0)
                  .right((ICON - ROW) / 2),
          ),
      );
  }
}
