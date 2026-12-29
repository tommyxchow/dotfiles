// A list that holds still under the pointer, on Home, in Docs, in the sidebar, and in Changes and Files.

import { window } from "herdr";
import { within } from "./hover-card.js";
import { NEXT } from "./motion.js";

// The list as it was when the pointer came onto it, so no row moves as you go to press it. A pointer left lying there lets
// go of it soon, and sooner in a window you aren't in. Not at once there: a pointer moving over it holds it again, and each time it lets go
// the list is drawn, which on Home was the whole page every second.
const HOLD_MS = 5000,
  BEHIND_MS = 1000,
  LOOK_MS = 100;
export class HeldList {
  tips = null;
  asks = null;
  at = 0;
  dueAt = null;
  spent = false; // Whether the read that waited last went ahead under a pointer still on the list.
  hold(asks, now = Date.now()) {
    this.asks = asks;
    this.at = now;
  }
  drop() {
    this.asks = null;
  }
  // Once a second. True when it just let go.
  tick(now = Date.now()) {
    if (!this.asks || now - this.at < (window()?.active ? HOLD_MS : BEHIND_MS)) return false;
    this.drop();
    return true;
  }
  // For a list read from disk again and again: whether that waits, now that it's `due` or not. It does while the list is held, and for
  // HOLD_MS at most, however long the pointer goes on moving.
  waits(due, now = Date.now()) {
    if (this.tips?.activePreview) this.hold(true, now);
    this.tick(now);
    this.dueAt = due && this.asks ? (this.dueAt ?? now) : null;
    if (this.dueAt === null || now - this.dueAt >= HOLD_MS) {
      if (due) this.spent = this.dueAt !== null;
      this.dueAt = null;
      return false;
    }
    return true;
  }
  // The same for a read that had begun before the pointer came: what it found waits here until it may move the rows. One that
  // waited before it began has had its time. `wanted` is false once nothing needs what it found.
  async settles(cx, wanted = () => true) {
    const from = Date.now();
    while (!this.spent && wanted()) {
      this.tick();
      if ((!this.asks && !this.tips?.activePreview) || Date.now() - from >= HOLD_MS) return;
      await cx.sleep(LOOK_MS);
    }
  }
  // `el` is what such a list is in, and has an id.
  on(el) {
    return el
      .on_mouse_move(() => this.hold(true))
      .on_hover((over) => {
        if (over) this.hold(true);
        else this.drop();
      });
  }
}

// Whether the pointer is on a list, for a finished row that waits for it to go, however long it rests: everything under that
// row moves as it leaves, and someone who has stopped to read is about to click. `here` is what it's on of the list, and
// `cards` its hover cards, which count while one is up, since a card moves with its row. `waits` is whether a row does, noted
// by the draw that kept it, which starts by clearing it. `told` draws the list again.
export class Resting {
  here = new Set();
  cards = new Set();
  box = null;
  waits = false;
  told = (cx) => cx.notify();
  kept = new Map();
  behind = null;
  get resting() {
    if (!window()?.active) return false;
    // Herdr doesn't tell the list that the pointer went from it into a card, so where it is says.
    const at = globalThis.window?.mouse_position?.();
    if (at && this.box && !within(at, this.box)) this.here.delete("lists");
    return this.here.size > 0 || [...this.cards].some((cards) => cards.reading);
  }
  // `box` is where the list is, from a move over it.
  rests(name, on, cx, box) {
    if (box) this.box = box;
    if (on) {
      this.here.add(name);
      return;
    }
    if (!this.here.delete(name)) return;
    cx.timer.after(NEXT, (cx) => {
      if (this.waits && !this.resting) this.told(cx);
    });
  }
  // Puts that on the element the whole list is in. `moved` is for what else a move there does.
  on(el, moved = (_cx) => {}) {
    return el
      .on_hover((over, cx) => this.rests("lists", over, cx))
      .on_mouse_move(({ bounds }, cx) => {
        this.rests("lists", true, cx, bounds);
        moved(cx);
      });
  }
  // How much longer such a row stays, for `leaving` in motion.js.
  held() {
    const { resting } = this;
    if (resting) this.waits = true;
    return resting ? Infinity : 0;
  }
  // What else would move the rows, like whether a line is there: as it was last drawn while the pointer is on the list. `by` is what it goes
  // by apart from that, like the width, and with another it's as it is `now`.
  keep(name, now, by = null) {
    const was = this.kept.get(name);
    if (was && was.by === by && was.now !== now && this.resting) {
      this.waits = true;
      return was.now;
    }
    this.kept.set(name, { now, by });
    return now;
  }
  // A list that only lost some, or has them in another order, keeps each where it was, as it is now. With a new one it's the list as it is.
  keepAll(name, now, id) {
    const was = this.kept.get(name)?.now,
      had = new Set(was?.length && this.resting ? was.map(id) : []); // Nothing to compare for most draws.
    if (had.size && now.every((one) => had.has(id(one)))) {
      const live = new Map(now.map((one) => [id(one), one]));
      if (was.length !== now.length || was.some((one, i) => id(one) !== id(now[i]))) this.waits = true;
      return was.map((one) => live.get(id(one)) ?? one);
    }
    this.kept.set(name, { now, by: null });
    return now;
  }
  // Over and over while the list is on screen. Past the window's edge Herdr never says the pointer left, so in another window
  // it's on nothing until it moves here again.
  left(cx) {
    if (!window()?.active) this.here.clear();
    if (this.waits && !this.resting) this.told(cx); // Its card closed, or it went past the edge.
  }
}
