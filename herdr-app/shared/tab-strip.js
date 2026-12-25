// How a row of tabs shares its room, in the window's row and in Docs: every tab is one width, whatever it says. As more open they all get
// narrower together, down to where names still tell them apart, and then the row goes sideways, resting on whole tabs at both ends.

import { View } from "gpui-kit";
import { HELD, isStill } from "./motion.js";

// How wide a tab is, the same in both rows: as much as there's room for up to `TAB_MOST`, and no less than `NARROW`, where the row goes
// sideways instead (2026-12-24). At the most all of the 597 names my sessions had read whole, and two thirds of my 286 doc titles, which
// are whole sentences. At the least 2 of those titles look alike, and 21 of the names. Among 137 names of one week's tasks none did.
export const TAB_MOST = 240,
  NARROW = 130;

// How many whole tabs of `least` or more show at once in `room`, and how wide each is.
function evenly(room, { least, most, gap = 0 }) {
  const whole = Math.max(1, Math.floor((room + gap) / (least + gap)));
  return { whole, each: Math.max(0, Math.min(most, Math.floor((room + gap) / whole - gap))) };
}
// One width for `many` tabs in `room`, less `button` for the list of them all once the row goes sideways.
function shared(many, room, { least, most, gap = 0, button = 0 }) {
  const each = Math.floor((room + gap) / many - gap);
  return each >= least || many === 1
    ? { fits: true, whole: many, each: Math.max(0, Math.min(most, each)) }
    : { fits: false, ...evenly(room - button, { least, most, gap }) };
}

// Tabs widening once the pointer has left the row. For anything else, like a window made smaller, they're the new width at once.
const WIDEN = { duration: 160, easing: "ease-out" };
// How long a pointer that doesn't move on the row still keeps the tabs as wide as they are, since Herdr doesn't say it left by the window's edge.
const STILL = 8000;

// The row follows the fingers over FOLLOW, so many small steps read as one movement, and comes to rest on whole tabs REST_MS
// after the last one. A turn of the wheel under a whole line is one of many, and any other goes on by a tab.
const FOLLOW = { duration: 70, easing: "ease-out" },
  SETTLE = { duration: 180, easing: "ease-out" };
const REST_MS = 110,
  NOTCH_MS = 60;
// One swipe is one way, up or sideways, until a pause this long. How far past a whole tab still counts as a slip.
const PAUSE = 250,
  SLIP = 0.12;

// The row on its own while a swipe moves it, so each small step draws the tabs and not the page around them.
class Moving extends View {
  init({ strip }) {
    this.strip = strip;
  }
  render() {
    return this.strip.build();
  }
}

// Where such a row is. A page that takes long to draw hands over its `cx` as it starts. `at` is the tab at its start, counted from 0 and between two of them while it moves.
export class TabStrip {
  constructor(cx = null) {
    this.page = cx;
    this.view = null;
    this.free = false;
    this.build = null;
    this.id = null;
    this.shape = "";
    this.kept = false;
    this.at = 0;
    this.all = 0;
    this.whole = 1;
    this.pitch = 0;
    this.way = 0;
    this.policy = SETTLE;
    this.moving = null;
    this.swipe = { at: 0, side: false };
    this.notched = 0;
    this.last = null; // What the tabs last shared: { of, many, fits, each }.
    this.over = false; // Whether the pointer is on the row, about to press,
    this.inside = false; // and whether it was when Herdr last said.
    this.movedAt = 0;
    this.still = null;
    this.waits = false; // Whether tabs would be another width without it.
    this.widens = HELD;
    this.busy = () => false; // Whether one is being dragged, which would jump off the pointer if it took another width.
  }

  // How wide each tab is, how many show whole, and whether that's all of them. While the pointer is on the row none changes width, so
  // closing one after another stays under it. `of` is what else the width goes by, like the row's: with another one, or one more tab, they
  // share it anew.
  share(many, room, { of = null, least, most, gap = 0, button = 0 }) {
    const { last } = this,
      next = shared(many, room, { least, most, gap, button });
    let now = { ...next, kept: false }; // Kept for the pointer, after a tab closed under it.
    if (this.over && last && last.of === of && many <= last.many) {
      const { each } = last,
        kept = many < last.many || last.kept;
      if (many * (each + gap) - gap <= room) now = { fits: true, whole: many, each, kept };
      else if (!last.fits && each <= room - button)
        now = { fits: false, whole: Math.floor((room - button + gap) / (each + gap)), each, kept };
    }
    if (last && last.each !== now.each) this.widens = this.waits && !this.over ? WIDEN : HELD;
    this.waits = this.over && (now.kept || now.each !== next.each);
    this.last = { of, many, fits: now.fits, each: now.each, kept: now.kept };
    return now;
  }
  // The row is gone, and Herdr doesn't say the pointer left what goes away under it.
  gone() {
    this.still?.cancel?.();
    this.over = this.inside = this.waits = false;
    this.last = null;
  }
  // A tab at that width.
  sized(el, each) {
    return el.w(each).transition("width", isStill() ? HELD : this.widens);
  }
  // Said as the pointer comes to the row and leaves it, and as it moves.
  hover(inside, cx) {
    this.inside = inside;
    if (inside) this.moved(cx);
    else this.letGo(cx);
  }
  moved(cx) {
    this.movedAt = Date.now();
    if (!this.inside || this.over) return;
    this.over = true;
    this.waitStill(cx, STILL);
  }
  waitStill(cx, ms) {
    this.still?.cancel?.();
    this.still = cx.timer.after(ms, (cx) => {
      const left = this.movedAt + STILL - Date.now();
      if (!this.over) return;
      if (left > 0) this.waitStill(cx, left);
      else this.letGo(cx);
    });
  }
  letGo(cx) {
    if (this.busy()) {
      this.still?.cancel?.();
      this.still = cx.timer.after(100, (cx) => (this.inside ? this.waitStill(cx, STILL) : this.letGo(cx)));
      return;
    }
    this.over = false;
    if (this.waits) cx.notify();
  }

  // The row as it's about to be drawn: `all` tabs, `whole` of them showing, each `pitch` from the next. With no pitch they all fit.
  lay({ all, whole = all, pitch = 0 }) {
    Object.assign(this, { all, whole, pitch });
    this.at = this.within(this.at);
  }
  within(at) {
    return Math.max(0, Math.min(at, this.all - this.whole));
  }
  get px() {
    return Math.round(this.at * this.pitch);
  }
  // Whether any of the tab in place `i` shows. At rest only whole ones do.
  shows(i) {
    return i > this.at - 1 && i < this.at + this.whole;
  }
  // The child that holds the tabs, moved to where the row is.
  place(el) {
    return el
      .relative()
      .left(-this.px)
      .when(!isStill(), (e) => e.transition("left", this.policy));
  }

  // Said on every draw after `lay`: the open tab is `id` in place `i`. Another one open comes into view, and so does one that was
  // in view before tabs came, went or got wider. One you went away from stays where it is.
  keep(id, i, cx) {
    const shape = `${i}|${this.whole}|${this.all}`;
    if (id !== this.id || (this.kept && shape !== this.shape)) this.show(i, cx);
    Object.assign(this, { id, shape, kept: i >= Math.round(this.at) && i < Math.round(this.at) + this.whole });
  }
  // What to draw for the row, which `build` makes. It's drawn again for every step of a swipe, with what the page last had.
  draw(build) {
    this.build = build;
    return this.free && this.view ? this.view : build();
  }
  // A press on a tab is heard by what draws it, which isn't the page while it moves.
  pressed() {
    if (this.free) this.page?.notify();
  }
  // Goes the shortest way that brings the tab in place `i` into view.
  show(i, cx) {
    if (i >= 0) this.go(i < this.at ? i : Math.max(this.at, i - this.whole + 1), cx);
  }
  go(at, cx) {
    const to = this.within(Math.round(at));
    if (to === this.at) return;
    this.at = to;
    this.policy = SETTLE;
    this.after(SETTLE.duration, cx);
  }
  // Draws once more when it has stopped, since what it left behind isn't drawn then.
  after(ms, cx, then = null) {
    this.moving?.cancel?.();
    const moving = (this.moving = cx.timer.after(ms, (cx) => {
      if (this.moving !== moving) return;
      this.moving = null;
      then?.(cx);
      if (!this.moving) this.free = false;
      this.said(cx);
    }));
  }

  // The page draws it all at the start and the end of a swipe, and the row alone in between.
  said(cx, was = this.free) {
    const { page, view } = this;
    if (was && this.free && view) cx.notify(view);
    else (page ?? cx).notify();
  }

  // Takes a turn of the wheel or a swipe when it's a sideways one, and says whether it was. A mouse's thumb wheel and a
  // trackpad say x, and so does Shift with the wheel, but for a few that keep it in y.
  wheel(e, cx, zoom = 1) {
    const { x, y } = e.delta,
      now = Date.now(),
      lines = Boolean(e.delta_lines),
      held = Boolean(e.modifiers?.shift) && !x;
    const side =
      !lines && now - this.swipe.at < PAUSE && e.touch_phase !== "started"
        ? this.swipe.side
        : held || Math.abs(x) > Math.abs(y);
    this.swipe = { at: lines ? 0 : now, side };
    if (!side) return false;
    const by = -(held ? y : x) / zoom;
    if (!by || !this.pitch) return true;
    if (Math.sign(by) !== this.way) {
      this.way = Math.sign(by);
      this.notched = 0;
    }
    if (lines && Math.abs(held ? e.delta_lines.y : e.delta_lines.x) >= 1) {
      if (now - this.notched >= NOTCH_MS) {
        this.notched = now;
        this.go(this.way > 0 ? Math.floor(this.at + 1e-6) + 1 : Math.ceil(this.at - 1e-6) - 1, cx);
      }
    } else {
      const to = this.within(this.at + by / this.pitch),
        was = this.free;
      if (to === this.at && !this.moving) return true; // Already at the end it's pushed to.
      if (this.page) {
        this.view ??= this.page.new(Moving, { strip: this });
        this.free = true;
      }
      this.policy = FOLLOW;
      const same = to === this.at;
      this.at = to;
      this.after(REST_MS, cx, (cx) => this.rest(cx));
      if (!same) this.said(cx, was);
      return true;
    }
    this.said(cx);
    return true;
  }
  // On to the next whole tab the way it was going, or back to the last one after a slip.
  rest(cx) {
    const on = Math.floor(this.at),
      part = this.at - on;
    this.go(this.way > 0 ? (part > SLIP ? on + 1 : on) : part < 1 - SLIP ? on : on + 1, cx);
  }
}
