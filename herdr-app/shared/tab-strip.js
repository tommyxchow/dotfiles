// The window's tabs and Docs: keep the open name whole first, then share the rest, widest giving way first.

import { View } from "gpui-kit";
import { settings } from "herdr";
import { HELD, isStill } from "./motion.js";
import { TabCross } from "./tab-cross.js";
import { TabNames } from "./tab-name.js";
import { sideThumb } from "./scroll-bar.js";

// Enough for a sentence as a title. Below 130 too many names read alike, so the row goes sideways.
export const TAB_MOST = 400,
  NARROW = 130;

// Herdr rounds each box to whole pixels of the screen, and over twenty tabs what that takes or adds moved the row off its whole tabs. So a tab's
// room, with the gap after it, is a multiple of this at the zoom you have: whole pixels too on a screen of 125, 150 or 175 percent, of which no
// panel is told.
const STEP = 4,
  NEAR = 0.01; // What adding up such parts can be off by.

const sum = (all) => all.reduce((some, one) => some + one, 0),
  startsOf = (takes) => takes.reduce((at, one) => [...at, at.at(-1) + one], [0]);
// The most any of `takes` may be for all of them to fit in `room`.
function level(takes, room) {
  let many = takes.length;
  for (const one of takes.toSorted((a, b) => a - b)) {
    if (one * many > room) return room / many;
    room -= one;
    many--;
  }
  return Infinity;
}

// How long a pointer that doesn't move on the row still keeps the tabs as wide as they are, since Herdr doesn't say it left by the window's edge.
const STILL = 8000;
// How long a name has to stand before the next one gets its room at once. One that comes sooner waits until it has stood as long itself, so one
// that counts or spins doesn't keep moving the tabs after it.
const STANDS = 3000;

// The row follows the fingers over FOLLOW, so many small steps read as one movement, and comes to rest on whole tabs REST_MS
// after the last one. A turn of the wheel under a whole line is one of many, and any other goes on by a tab.
const FOLLOW = { duration: 70, easing: "ease-out" },
  SETTLE = { duration: 180, easing: "ease-out" };
// The room of a tab that isn't in the strip, its gap with it, in the same whole steps.
export const inSteps = (px) => {
  const step = STEP / (settings()?.zoom ?? 1);
  return Math.ceil((px - NEAR) / step) * step;
};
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
    this.cross = new TabCross();
    this.labels = new TabNames();
    this.view = null;
    this.free = false;
    this.build = null;
    this.id = null;
    this.shape = "";
    this.kept = false;
    this.at = 0;
    this.starts = [0]; // Where each tab starts, and where the last one ends, each with the gap after it,
    this.seen = Infinity; // and how much of that shows.
    this.stays = 0; // A place it may rest at past its end.
    this.way = 0;
    this.policy = SETTLE;
    this.moving = null;
    this.swipe = { at: 0, side: false };
    this.notched = 0;
    this.names = new Map(); // What each tab's width goes by, by its id, as { want }, with its last `name` and since when it's that (`at`).
    this.last = null; // How the tabs last shared the room: { of, same, sideways, takes, cut, closed }.
    this.fresh = ""; // What they last shared it anew for.
    this.over = false; // Whether the pointer is on the row, about to press,
    this.inside = false; // and whether it was when Herdr last said.
    this.movedAt = 0;
    this.still = null;
    this.waits = false; // Whether tabs would be another width without it.
    this.widens = HELD;
    this.busy = () => false; // Whether one is being dragged, which would jump off the pointer if it took another width.
  }

  // Shares `room` among `tabs`, each { id, name, want, stays }, with how wide it is to say all it has, and whether it has no ×. `open` is the open one's id, which stays in sight, or null while one is dragged, `of` what else the row goes by, like
  // its width, and `button` the room of the list of them all, once the row goes sideways.
  // Nothing changes width while the pointer is on the row or a swipe moves it. Then each keeps what it had, and a new one takes what's free. But
  // one that comes where another closed ends where that one did, so its × is under the pointer that closes one after another.
  fit(tabs, room, { of = null, open = null, gap = 0, button = 0 }, cx) {
    const step = STEP / (settings()?.zoom ?? 1),
      down = (px) => Math.floor(px / step) * step,
      up = (px) => Math.ceil((px - NEAR) / step) * step;
    const said = this.settled(tabs, cx),
      all = room + gap + NEAR,
      some = all - button,
      most = down(TAB_MOST + gap),
      narrow = down(NARROW + gap),
      wants = said.map(({ want }) => Math.min(most, up(want + gap))),
      { last } = this,
      kept = this.over ? this.replaced(tabs) : (last?.takes ?? new Map()),
      isNew = tabs.map(({ id }) => !kept.has(id)),
      free = down(
        level(
          wants.filter((_, i) => isNew[i]),
          all - sum(tabs.map(({ id }) => kept.get(id) ?? 0)),
        ),
      ),
      had = tabs.map(({ id }, i) => kept.get(id) ?? Math.min(wants[i], Math.max(free, narrow))),
      holds =
        last?.of === of &&
        (this.over || !Number.isInteger(this.at)) &&
        (sum(had) <= all || (last.sideways && !isNew.includes(true) && Math.max(...had) <= some)),
      closed = holds && (last.closed || tabs.length < last.takes.size); // Kept for the pointer, after a tab closed under it.
    for (const id of this.cross.seen.keys()) if (!this.names.has(id)) this.cross.seen.delete(id);
    const least = holds ? had : wants.map((one) => Math.min(one, narrow)),
      gone = closed && this.over ? this.goneBefore(tabs) : 0;
    if (gone) this.at = Math.max(0, this.at - gone);
    // Nor does the row slide back to fill its end as the last ones close.
    this.stays = closed && this.over ? Math.max(0, Math.min(this.at, tabs.length - 1)) : 0;
    const sideways = tabs.length > 1 && (this.stays > 0 || sum(least) > all),
      active = tabs.findIndex(({ id }) => id === open);
    const share = (from, count, room) => {
      const visible = wants.slice(from, from + count);
      const here = active - from;
      let first = 0;
      if (here >= 0 && here < visible.length) {
        visible[here] = 0;
        first = Math.min(wants[active], down(room - sum(visible.map((one) => Math.min(one, narrow)))));
      }
      const limit = down(Math.min(room, level(visible, room - first)));
      return wants.map((one, i) => (first && i === active ? first : Math.min(one, limit)));
    };
    let takes = holds ? had : sideways ? wants : share(0, tabs.length, all);
    // What comes into view is found with each at its least, and then those in view share all of it, or there'd be a hole after them. One alone
    // there is as wide as what it says.
    this.lay(sideways ? least : takes, sideways ? some : all);
    if (open !== null) this.keep(open, active, `${wants}|${this.seen}`, cx);
    if (sideways && !holds) {
      const { whole } = this,
        at = Math.round(this.at);
      takes = share(at, whole, some);
      let left = some - sum(takes.slice(at, at + whole));
      for (let i = 0; whole > 1 && left >= step && i < (whole * TAB_MOST) / STEP; i++) {
        const one = at + (i % whole);
        if (takes[one] + step > wants[one] + NEAR) continue; // Never wider than what it says.
        takes[one] += step;
        left -= step;
      }
      this.starts = startsOf(takes);
    }
    const is = `${[of, room, ...wants, this.at, open]}`,
      same = `${[of, room, ...tabs.map(({ id }) => id)]}`;
    if (!holds) this.fresh = is;
    this.waits = this.over && is !== this.fresh;
    if (last && tabs.some(({ id }, i) => last.takes.has(id) && last.takes.get(id) !== takes[i]))
      this.widens = last.same === same ? SETTLE : HELD; // For anything else, like a window made smaller, they're the new width at once.
    this.gap = gap;
    this.last = {
      of,
      same,
      sideways,
      takes: new Map(tabs.map(({ id }, i) => [id, takes[i]])),
      cut: holds ? last.cut : new Set(tabs.filter((_, i) => takes[i] < wants[i] - NEAR).map(({ id }) => id)),
      closed,
      stays: new Set(tabs.filter(({ stays }) => stays).map(({ id }) => id)),
    };
  }
  // One that left for another place didn't close, so none takes its width.
  left(id) {
    this.last?.takes.delete(id);
  }
  // How many closed before the ones in sight.
  goneBefore(tabs) {
    const now = new Set(tabs.map(({ id }) => id));
    return [...this.last.takes.keys()].slice(0, Math.floor(this.at)).filter((id) => !now.has(id)).length;
  }
  // What each tab had, with one that comes where another closed in sight as wide as that one was, unless that had no × to press.
  replaced(tabs) {
    const { takes = new Map() } = this.last ?? {},
      now = new Set(tabs.map(({ id }) => id)),
      ids = [...takes.keys()],
      had = new Map(takes);
    for (const [i, id] of ids.entries()) {
      if (now.has(id) || this.last.stays.has(id)) continue;
      const next = i >= Math.floor(this.at) && ids.slice(i + 1).find((one) => now.has(one));
      this.cross.replaced(id, next);
      if (next && had.get(next) === takes.get(next)) had.set(next, takes.get(id));
    }
    return had;
  }
  // What each tab's width goes by: a name as STANDS has it, and what else a tab shows at once. So is a name that's `settled`, a page's or that
  // of a session with no title yet, which none counts in: back from a doc within three seconds, the tab stood as wide as its title around the word
  // Docs (2026-12-29).
  settled(tabs, cx) {
    const now = Date.now();
    this.names = new Map(
      tabs.map(({ id, ...says }) => {
        const was = this.names.get(id),
          isSame = was?.name === says.name,
          at = isSame ? was.at : now;
        if (!was || says.settled || (isSame && !was.waits) || now - was.at >= STANDS) return [id, { ...says, at }];
        if (!isSame) cx.timer.after(STANDS + 20, (cx) => cx.notify());
        return [id, { ...was, name: says.name, at, waits: true }];
      }),
    );
    for (const id of this.labels.sizes.keys()) if (!this.names.has(id)) this.labels.sizes.delete(id);
    return [...this.names.values()];
  }
  // How wide the tab `id` is, and how much of the row the tabs take.
  wide(id) {
    return this.last.takes.get(id) - this.gap;
  }
  // Whether the row had too little room for all the tab `id` says.
  cuts(id) {
    return this.last.cut.has(id);
  }
  // The row ends with its last whole tab, so what's left over isn't a hole in it. On the way it goes from one such width to the next.
  get shown() {
    if (this.fits) return this.starts.at(-1);
    const from = Math.floor(this.at),
      wide = (i) => this.starts[i + this.wholeFrom(i)] - this.starts[i],
      here = wide(from);
    return from === this.at ? here : here + (this.at - from) * (wide(from + 1) - here);
  }
  // What's as wide as that goes along while the row slides to a tab.
  slides(el) {
    return this.moving && !this.pulling && !isStill() ? el.transition("width", this.policy) : el;
  }
  // The row is gone, and Herdr doesn't say the pointer left what goes away under it.
  gone() {
    if (this.last) this.cross = new TabCross();
    this.cancelPull();
    this.still?.cancel?.();
    this.over = this.inside = this.waits = false;
    this.last = null;
  }
  // A tab at that width, and what it lies in at that and the gap.
  sized(el, wide) {
    return el.w(wide).transition("width", isStill() ? HELD : this.widens);
  }
  // A menu or rename box takes the pointer without a leave event. Don't keep the old
  // width, fade or permission to close when it goes away.
  covered(motion, cx) {
    motion.away();
    this.cross = new TabCross();
    this.hover(false, cx);
    cx.notify();
  }
  // A move on the tab itself after Escape is enough, even without a fresh enter.
  onTab(id, motion, cx) {
    if (!this.inside) this.hover(true, cx);
    if (!motion.has(id)) motion.hovering(id)(true, cx);
  }
  // Said as the pointer comes to the row and leaves it, and as it moves.
  hover(inside, cx) {
    this.inside = inside;
    if (inside) this.moved(cx);
    else this.letGo(cx);
  }
  moved(cx) {
    this.cross.moved(cx);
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
    this.cross.moved(cx);
    if (this.busy()) {
      this.still?.cancel?.();
      this.still = cx.timer.after(100, (cx) => (this.inside ? this.waitStill(cx, STILL) : this.letGo(cx)));
      return;
    }
    this.over = false;
    if (this.waits) cx.notify();
  }

  // The row as it's about to be drawn: how much each tab takes, with the gap after it, and how much of them shows.
  lay(takes, seen) {
    if (seen !== this.seen || takes.length !== this.all) this.cancelPull();
    this.starts = startsOf(takes);
    this.seen = seen;
    this.at = this.within(this.at);
  }
  get all() {
    return this.starts.length - 1;
  }
  // The place the row goes no further than, with the last tab whole at its end.
  get end() {
    const { starts } = this;
    return Math.max(
      this.stays,
      Math.min(
        this.all - 1,
        starts.findIndex((start) => starts.at(-1) - start <= this.seen + NEAR),
      ),
    );
  }
  get fits() {
    return !this.end;
  }
  // How many whole tabs show.
  get whole() {
    return this.wholeFrom(Math.round(this.at));
  }
  wholeFrom(from) {
    const { starts } = this;
    return Math.max(1, starts.findLastIndex((start) => start <= starts[from] + this.seen + NEAR) - from);
  }
  within(at) {
    return Math.max(0, Math.min(at, this.end));
  }
  // How far along a place is, and back.
  pxAt(at) {
    const i = Math.floor(at),
      start = this.starts[i];
    return start + (at - i) * ((this.starts[i + 1] ?? start) - start);
  }
  placeAt(px) {
    const i = Math.max(
      0,
      this.starts.findLastIndex((start, i) => i < this.all && start <= px),
    );
    return i + (px - this.starts[i]) / (this.starts[i + 1] - this.starts[i]);
  }
  get px() {
    return this.pxAt(this.at);
  }
  cancelPull() {
    if (!this.pulling) return;
    this.at = Math.round(this.at);
    this.pulling = this.moving = null;
  }
  // Follow the pointer between whole tabs or columns. Releasing uses the same stops as a swipe.
  bar(t, id, width, left = 0) {
    if (this.fits || width <= 1) {
      this.cancelPull();
      return [];
    }
    const most = this.pxAt(this.end),
      long = Math.min(width - 1, Math.max(40, (width * this.seen) / (this.seen + most))),
      run = width - long;
    const done = (cx) => {
      if (!this.pulling) return;
      this.pulling = null;
      this.moving = null;
      this.go(Math.round(this.at), cx);
      this.said(cx);
    };
    return [
      sideThumb(t, `${id}-thumb`, left + (run * this.px) / most, long, Boolean(this.pulling), (e, cx) => {
        this.moving?.cancel?.();
        this.free = false;
        this.policy = { ...HELD, easing: "ease-out" };
        this.moving = this.pulling = { x: e.position.x, start: this.px, by: most / run / (settings().zoom ?? 1) };
        this.said(cx);
      }).when(Boolean(this.pulling), (el) =>
        el
          .on_window_mouse_move((e, cx) => {
            if (!this.pulling) return;
            if (e.pressed_button !== "left") return done(cx);
            const { start, x, by } = this.pulling;
            this.at = this.within(this.placeAt(start + (e.position.x - x) * by));
            this.said(cx);
          })
          .on_window_mouse_up("left", (_e, cx) => done(cx)),
      ),
    ];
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

  // Said on every draw: the open tab is `id` in place `i`, in a row of this `shape`. Another one open comes into view, and so does one that
  // was in view before tabs came, went or got wider. One you went away from stays where it is.
  keep(id, i, shape, cx) {
    shape += `|${i}`;
    if (id !== this.id || (this.kept && shape !== this.shape)) this.show(i, cx);
    Object.assign(this, { id, shape, kept: this.shows(i) });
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
    const first = this.starts.findIndex((start) => this.starts[i + 1] - start <= this.seen + NEAR); // With this one whole at the end.
    if (i >= 0) this.go(Math.min(i, Math.max(this.at, first)), cx);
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
    if (this.pulling) return true;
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
    if (!by || this.fits) return true;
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
      const to = this.within(this.placeAt(this.pxAt(this.at) + by)),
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
