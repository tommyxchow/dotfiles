// A list that holds still under the pointer, on Home, in Docs and in the sidebar.

import { window } from "herdr";
import { within } from "./hover-card.js";
import { NEXT } from "./motion.js";

// The list as it was when the pointer came onto it, so no row moves as you go to press it. A pointer left lying there lets
// go of it soon, and so does a window you aren't in.
const HOLD_MS = 5000;
export class HeldList {
  asks = null; at = 0;
  hold(asks, now = Date.now()) { this.asks = asks; this.at = now; }
  drop() { this.asks = null; }
  // Once a second. True when it just let go.
  tick(now = Date.now()) { if (!this.asks || (window()?.active && now - this.at < HOLD_MS)) return false; this.drop(); return true; }
}

// Whether the pointer is on a list, for a finished row that waits for it to go, however long it rests: everything under that
// row moves as it leaves, and someone who has stopped to read is about to click. `here` is what it's on of the list, and
// `cards` its hover cards, which count while one is up, since a card moves with its row. `waits` is whether a row does, noted
// by the draw that kept it, which starts by clearing it. `told` draws the list again.
export class Resting {
  here = new Set(); cards = new Set(); box = null; waits = false; told = (cx) => cx.notify();
  get resting() {
    if (!window()?.active) return false;
    // Herdr doesn't tell the list that the pointer went from it into a card, so where it is says.
    const at = globalThis.window?.mouse_position?.();
    if (at && this.box && !within(at, this.box)) this.here.delete("lists");
    return this.here.size > 0 || [...this.cards].some((cards) => cards.warm);
  }
  // `box` is where the list is, from a move over it.
  rests(name, on, cx, box) {
    if (box) this.box = box;
    if (on) { this.here.add(name); return; }
    if (!this.here.delete(name)) return;
    cx.timer.after(NEXT, (cx) => { if (this.waits && !this.resting) this.told(cx); });
  }
  // Puts that on the element the whole list is in. `moved` is for what else a move there does.
  on(el, moved = () => {}) { return el.on_hover((over, cx) => this.rests("lists", over, cx)).on_mouse_move(({ bounds }, cx) => { this.rests("lists", true, cx, bounds); moved(cx); }); }
  // How much longer such a row stays, for `leaving` in motion.js.
  held() { const { resting } = this; if (resting) this.waits = true; return resting ? Infinity : 0; }
  // Over and over while the list is on screen. Past the window's edge Herdr never says the pointer left, so in another window
  // it's on nothing until it moves here again.
  left(cx) {
    if (!window()?.active) this.here.clear();
    if (this.waits && !this.resting) this.told(cx); // Its card closed, or it went past the edge.
  }
}
