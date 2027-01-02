// The one control that says which day, week or month is shown, over Activity (activity-calendar.js) and over your requests by when you asked
// (asked-dates.js): an arrow at each side steps to the one
// before and after, the date between them opens a small month to pick a day from, and away from today "Today" is beside it. It's as wide
// whatever the date, in every view, so an arrow pressed again and again stays under the pointer.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home } from "herdr";
import { ACTIVITY_DIR, dayIn, dayOf } from "./shared/activity.js";
import { iconButton, textButton } from "./shared/buttons.js";
import { daysAgo, longDay } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { FLOAT_ENDS, FLOAT_PAD, ICON, ROW, TEXT, lookOf, mix, nested, textStyle } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { lights } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { readdir } from "./shared/where.js";
import { weekWords } from "./activity-week.js";
import { TINTS } from "./activity-month.js";
import { monthStart, monthWords, weeksIn } from "./month-days.js";

// "Today", "Yesterday", or "Tuesday, December 22", and `short` as "Tue, Dec 22" where a page has no room for that.
export const dateWords = (at, now, short = false) =>
  ["Today", "Yesterday"][daysAgo(at, now)] ??
  (short ? longDay(at).replace(/(\w{3})\w*, (\w{3})\w*/, "$1, $2") : longDay(at));

const SIDE = 9, // Around the date.
  GAP = 6,
  LEAD = ICON + GAP,
  BESIDE = 8; // From the control to "Today".
const wideFor = (words) => Math.ceil(textPx(words, TEXT)) + LEAD + 2 * SIDE;
const longestPx = () => wideFor("Wednesday, September 30"),
  shortestPx = () => wideFor("Wed, Sep 30");
const todayPx = () => Math.ceil(textPx("Today", TEXT)) + 20;
// How wide the date is on a page this wide, and what all of it takes with "Today" beside it.
const dateRoom = (column) => (2 * ROW + longestPx() + BESIDE + todayPx() <= column ? longestPx() : shortestPx());
export const datesPx = (column) => 2 * ROW + dateRoom(column) + BESIDE + todayPx();

// The small month: from the control's left edge to the end of the date, or as wide as seven days need, with room kept for the six weeks some months are in.
const CELL = 30,
  WEEKS = 6,
  EDGE = FLOAT_PAD + 1;
export const SMALL_TALL = ROW + CELL * (WEEKS + 1) + 2 * FLOAT_ENDS;
const cornerIn = (t) => nested(lookOf(t).box, EDGE); // What a menu's rows have.

// The days that have a file of the log.
export async function daysWithFile() {
  const files = await readdir(`${home().replace(/\\/g, "/")}/${ACTIVITY_DIR}`).catch(() => []);
  return new Set(
    files
      .map((file) => (typeof file === "string" ? file : file.name))
      .filter((name) => name.endsWith(".jsonl"))
      .map(dayIn)
      .filter(Boolean),
  );
}

// `over` is what it's over, and all it knows of that:
//   id                    what its parts' ids begin with
//   view, isAll           "day", "week" or "month", and whether that shows every day at once
//   shownAt(), steps()    midnight of what's shown, and { before, after }, whether there's any that way. `none` says why there's none before
//   turn(by), home(), pick(at)   one on or back, to today, and to a day of the small month, each with `cx`
//   days                  what the small month goes by: `from()`, a list that's another one once more is known, `known()`, { days, since }, the days with
//                         something and how far back that's sure, `files()`, a promise of those with a file, `has(day)` whether one of those has
//                         any, `shades(weeks)` how strong each one's color is, and `says(day)`, its tooltip
//   holds                 whether the small month stays open after a day is pressed, for a second one (activity-recap.js)
//   now(), words(at, isShort)   where a day doesn't begin at midnight what time it is by its own, and the date in other words, if it has either or any just now
export class Dates extends Menu {
  constructor(over, cx) {
    super(`${over.id}-date`, cx);
    this.over = over;
    this.start = null; // Midnight the month it shows starts at, while it's open.
    this.year = null; // Browse years without changing the month until one is picked.
    this.known = new Set(); // The days the log has read something of, what that's from, and how far back it had read by then.
    this.knownOf = [];
    this.knownFrom = 0;
    this.files = new Set(); // The days with a file of it, as it was opened.
  }

  setOpen(open, cx) {
    if (open && !this.open) {
      this.start = monthStart(this.over.shownAt());
      this.year = null;
      this.learn(); // At the press, since a draw has no time for it.
      cx.spawn(async (cx) => {
        this.files = await this.over.days.files(cx);
        cx.notify();
      });
    }
    super.setOpen(open, cx);
  }
  learn(from = this.over.days.from()) {
    const { days, since } = this.over.days.known();
    this.known = days;
    this.knownOf = from;
    this.knownFrom = since;
  }
  // Whether a day has anything to go to. Those the log hadn't read yet have a file, or none.
  has({ at, day, is }) {
    if (is === "ahead") return false;
    if (is === "today") return true;
    if (at >= this.knownFrom) return this.known.has(day);
    return this.files.has(day) && this.over.days.has(day);
  }

  now() {
    return this.over.now?.() ?? Date.now();
  }
  // What it says, by the view it's over.
  words(column) {
    const { over } = this,
      at = over.shownAt(),
      isShort = dateRoom(column) === shortestPx();
    const own = over.words?.(at, isShort);
    if (own) return own;
    if (over.view === "month") return monthWords(at);
    if (over.view === "week") return weekWords(at);
    return over.isAll ? "Every day" : dateWords(at, this.now(), isShort);
  }

  draw(t, column, cx) {
    if (this.open) this.relearn(cx);
    const { over } = this,
      { id: its, view } = over,
      { corner, key } = lookOf(t),
      now = this.now(),
      wide = dateRoom(column),
      { before, after, none = null } = over.steps(),
      under = ROW + wide, // From the control's left edge, where the first arrow is, to the end of the date.
      width = Math.max(under, 7 * CELL + 2 * EDGE),
      day = view === "day" && !over.isAll ? over.shownAt() : null,
      near = day !== null && daysAgo(day, now) < 2; // Its name leaves the date out.
    const step = (id, icon, on, by) =>
      iconButton(
        `${its}-${id}`,
        `mods/tc-docs/${icon}.svg`,
        on,
        t,
        (cx) => over.turn(by, cx),
        (by < 0 && !on && none) || `The ${view} ${id}`,
      );
    // The icon stays where it is, whatever the words say, and they're in the middle of what's left.
    const face = h_flex()
      .w(wide)
      .px(SIDE)
      .gap(GAP)
      .items_center()
      .text_color(t.foreground)
      .child(svg("mods/tc-docs/calendar.svg").size(ICON).flex_none().text_color(t.muted))
      .child(
        h_flex()
          .flex_1()
          .justify_center()
          .child(div().whitespace_nowrap().child(this.words(column))),
      );
    return h_flex()
      .gap(BESIDE)
      .items_center()
      .child(
        h_flex()
          .flex_none()
          .rounded(corner)
          .bg(key)
          .child(step("before", "arrow-left", before, -1))
          .child(
            this.render(t, face, [], {
              width,
              align: width === under ? "right" : "left",
              icon: wide,
              tip: near ? { title: longDay(day), under: "Pick another day" } : "Pick a day",
              tall: SMALL_TALL,
              draws: () => this.small(t, width, day),
            }),
          )
          .child(step("after", "arrow-right", after, 1)),
      )
      .when(after, (el) => el.child(textButton(`${its}-today`, "Today", t, (cx) => over.home(cx), null, true)));
  }
  // More of the log can be read, or another project picked, while it's open.
  relearn(cx) {
    const from = this.over.days.from();
    if (this.learning || from.every((one, i) => one === this.knownOf[i])) return;
    this.learning = true;
    cx.timer.after(0, (cx) => {
      this.learning = false;
      this.learn();
      cx.notify();
    });
  }

  months(t, width, now) {
    const available = new Set();
    for (const day of this.known) available.add(day.slice(0, 7));
    // Before the part already read, use the same evidence as the day picker.
    for (const day of this.files) {
      if (new Date(`${day}T00:00:00`).getTime() < this.knownFrom && this.over.days.has(day))
        available.add(day.slice(0, 7));
    }
    const month = (index) => {
      const at = new Date(this.year, index, 1).getTime(),
        key = dayOf(at).slice(0, 7),
        id = `${this.over.id}-month-${key}`,
        face = h_flex()
          .id(id)
          .w((width - 2 * EDGE) / 3)
          .h(CELL * 1.5)
          .items_center()
          .justify_center()
          .rounded(cornerIn(t))
          .child(monthWords(at).slice(0, 3));
      if (at > now || !available.has(key)) return face.text_color(mix(t.popover, t.dim, 0.5));
      return face
        .cursor_pointer()
        .when(at === this.start, (e) => e.bg(t.selected).map(textStyle.label))
        .map(lights(t, id, { radius: cornerIn(t), color: t.hover, press: t.selected }))
        .on_click((_e, cx) => {
          this.start = at;
          this.year = null;
          cx.notify();
        });
    };
    return Array.from({ length: 4 }, (_, row) => h_flex().children([0, 1, 2].map((i) => month(row * 3 + i))));
  }
  // A month to pick a day from. Today has the mark it has in the Month view, the day shown an edge that leaves its green, and one with nothing in it is dim.
  small(t, width, shown) {
    const now = this.now(),
      { id: its, days } = this.over,
      browsing = this.year !== null,
      first = [...this.files, ...this.known].reduce((least, day) => (day < least ? day : least), dayOf(now)),
      turn = (by) => (cx) => {
        if (browsing) this.year += by;
        else this.start = monthStart(this.start, by);
        cx.notify();
      };
    const step = (id, icon, on, by) =>
      iconButton(
        `${its}-pick-${id}`,
        `mods/tc-docs/${icon}.svg`,
        on,
        t,
        turn(by),
        `The ${browsing ? "year" : "month"} ${id}`,
        cornerIn(t),
      );
    const panel = v_flex()
      .py(FLOAT_ENDS)
      .child(
        h_flex()
          .h(ROW)
          .flex_none()
          .justify_between()
          .items_center()
          .child(
            step(
              "before",
              "arrow-left",
              browsing ? this.year > Number(first.slice(0, 4)) : dayOf(this.start) > first,
              -1,
            ),
          )
          .child(
            textButton(
              `${its}-pick-heading`,
              browsing ? String(this.year) : monthWords(this.start),
              t,
              (cx) => {
                this.year = browsing ? null : new Date(this.start).getFullYear();
                cx.notify();
              },
              null,
              true,
            ).map(textStyle.label),
          )
          .child(
            step(
              "after",
              "arrow-right",
              browsing ? this.year < new Date(now).getFullYear() : this.start < monthStart(now),
              1,
            ),
          ),
      );
    if (browsing) return panel.children(this.months(t, width, now));
    const weeks = weeksIn(this.start, now),
      shade = days.shades(weeks),
      cell = (width - 2 * EDGE) / 7,
      slot = () => h_flex().w(cell).h(CELL).flex_none().items_center().justify_center();
    return panel
      .child(
        h_flex().children(weeks[0].map(({ at }) => slot().text_color(lookOf(t).faint).child(longDay(at).slice(0, 2)))),
      )
      .children(
        weeks.map((week) =>
          h_flex().children(week.map((one) => (one.out ? slot() : slot().child(this.pick(t, one, shade(one), shown))))),
        ),
      );
  }
  pick(t, one, strong, shown) {
    const { at, day, is } = one,
      { over } = this,
      id = `${over.id}-pick-${day}`,
      isShown = at === shown,
      isToday = is === "today",
      face = h_flex()
        .id(id)
        .relative()
        .size(CELL - 2)
        .items_center()
        .justify_center()
        .rounded(cornerIn(t)),
      number = String(new Date(at).getDate()),
      edged = (el) => (isShown ? el.border_1().border_color(t.foreground).map(textStyle.emphasis) : el);
    if (!this.has(one))
      return face
        .text_color(mix(t.popover, t.dim, 0.5))
        .map(edged)
        .child(number);
    return face
      .cursor_pointer()
      .when(strong > 0, (el) => el.bg(mix(t.popover, t.finished, TINTS[strong])))
      .map(edged)
      .when(isToday, (el) => el.bg(t.foreground).text_color(t.background).map(textStyle.emphasis))
      .map(lights(t, id, { radius: cornerIn(t), color: t.hover, press: t.selected }))
      .map(tipOn(t, id, over.days.says?.(day) ?? null))
      .on_click((_e, cx) => {
        if (!over.holds) this.setOpen(false, cx);
        over.pick(at, cx);
      })
      .child(number);
  }
}
