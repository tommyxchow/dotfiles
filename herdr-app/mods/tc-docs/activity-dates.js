// The one control over Activity that says which day, week or month is shown (activity-calendar.js): an arrow at each side steps to the one
// before and after, the date between them opens a small month to pick a day from, and away from today "Today" is beside it. It's as wide
// whatever the date, in every view, so an arrow pressed again and again stays under the pointer.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home } from "herdr";
import { ACTIVITY_DIR, dayIn, dayOf } from "./shared/activity.js";
import { iconButton, textButton } from "./shared/buttons.js";
import { daysAgo, longDay } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { FLOAT_ENDS, FLOAT_PAD, ICON, ROW, TEXT, lookOf, mix, nested } from "./shared/look.js";
import { Menu } from "./shared/menu.js";
import { only } from "./shared/projects.js";
import { lights } from "./shared/motion.js";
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
const LONGEST = wideFor("Wednesday, September 30"),
  SHORTEST = wideFor("Wed, Sep 30");
const TODAY_PX = Math.ceil(textPx("Today", TEXT)) + 20;
// How wide the date is on a page this wide, and what all of it takes with "Today" beside it.
const dateRoom = (column) => (2 * ROW + LONGEST + BESIDE + TODAY_PX <= column ? LONGEST : SHORTEST);
export const datesPx = (column) => 2 * ROW + dateRoom(column) + BESIDE + TODAY_PX;

// The small month: from the control's left edge to the end of the date, or as wide as seven days need, with room kept for the six weeks some months are in.
const CELL = 30,
  WEEKS = 6,
  EDGE = FLOAT_PAD + 1;
const SMALL_TALL = ROW + CELL * (WEEKS + 1) + 2 * FLOAT_ENDS;
const cornerIn = (t) => nested(lookOf(t).box, EDGE); // What a menu's rows have.

export class Dates extends Menu {
  constructor(calendar, cx) {
    super("activity-date", cx);
    this.calendar = calendar;
    this.start = null; // Midnight the month it shows starts at, while it's open.
    this.known = new Set(); // The days the log has read something of, what that's from, and how far back it had read by then.
    this.knownOf = [];
    this.knownFrom = 0;
    this.files = new Set(); // The days with a file of it, as it was opened.
  }

  setOpen(open, cx) {
    if (open && !this.open) {
      this.start = monthStart(this.calendar.shownAt());
      this.calendar.month.recall();
      this.learn(); // At the press, since a draw has no time for it.
      cx.spawn(async (cx) => {
        const files = await readdir(`${home().replace(/\\/g, "/")}/${ACTIVITY_DIR}`).catch(() => []);
        this.files = new Set(
          files
            .map((file) => (typeof file === "string" ? file : file.name))
            .filter((name) => name.endsWith(".jsonl"))
            .map(dayIn)
            .filter(Boolean),
        );
        cx.notify();
      });
    }
    super.setOpen(open, cx);
  }
  learn(from = this.learnsFrom()) {
    const { page } = this.calendar,
      { log } = page;
    this.known = page.daysKnown();
    this.knownOf = from;
    this.knownFrom = !log.ready ? Infinity : log.more ? log.since : 0;
  }
  learnsFrom() {
    const { page } = this.calendar;
    return [page.told(), page.log.more, only(), page.looseIn];
  }
  // Whether a day has anything to go to. Those the log hadn't read yet have a file, or none, and with a project picked what was kept of them
  // says whether it's in there.
  has({ at, day, is }) {
    if (is === "ahead") return false;
    if (is === "today") return true;
    if (at >= this.knownFrom) return this.known.has(day);
    const project = only(),
      kept = project && this.calendar.page.looseIn !== project ? this.calendar.month.recall()[day] : null;
    return this.files.has(day) && (!kept || Boolean(kept.by[project]));
  }

  // What it says, by the view it's over.
  words(column) {
    const { calendar } = this,
      at = calendar.shownAt();
    if (calendar.view === "month") return monthWords(at);
    if (calendar.view === "week") return weekWords(at);
    return calendar.page.hits ? "Every day" : dateWords(at, Date.now(), dateRoom(column) === SHORTEST);
  }

  draw(t, column, cx) {
    if (this.open) this.relearn(cx);
    const { calendar } = this,
      { view, page } = calendar,
      { corner, key } = lookOf(t),
      now = Date.now(),
      wide = dateRoom(column),
      { before, after } = calendar.steps(),
      under = ROW + wide, // From the control's left edge, where the first arrow is, to the end of the date.
      width = Math.max(under, 7 * CELL + 2 * EDGE),
      day = view === "day" && !page.hits ? page.shownDay() : null,
      near = day !== null && daysAgo(day, now) < 2; // Its name leaves the date out.
    const step = (id, icon, on, by) =>
      iconButton(
        `activity-${id}`,
        `mods/tc-docs/${icon}.svg`,
        on,
        t,
        (cx) => calendar.turn(by, cx),
        `The ${view} ${id}`,
      );
    const face = h_flex()
      .gap(GAP)
      .items_center()
      .text_color(t.foreground)
      .child(svg("mods/tc-docs/calendar.svg").size(ICON).flex_none().text_color(t.muted))
      .child(div().whitespace_nowrap().child(this.words(column)));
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
      .when(after, (el) => el.child(textButton("activity-today", "Today", t, (cx) => calendar.home(cx), null, true)));
  }
  // More of the log can be read, or another project picked, while it's open.
  relearn(cx) {
    const from = this.learnsFrom();
    if (this.learning || from.every((one, i) => one === this.knownOf[i])) return;
    this.learning = true;
    cx.timer.after(0, (cx) => {
      this.learning = false;
      this.learn();
      cx.notify();
    });
  }

  // A month to pick a day from. Today has the mark it has in the Month view, the day shown an edge that leaves its green, and one with nothing in it is dim.
  small(t, width, shown) {
    const now = Date.now(),
      { month } = this.calendar,
      weeks = weeksIn(this.start, now),
      shade = month.isCounted() ? month.shades(weeks) : () => 0,
      cell = (width - 2 * EDGE) / 7,
      first = [...this.files, ...this.known].reduce((least, day) => (day < least ? day : least), dayOf(now)),
      turn = (by) => (cx) => {
        this.start = monthStart(this.start, by);
        cx.notify();
      },
      slot = () => h_flex().w(cell).h(CELL).flex_none().items_center().justify_center();
    const step = (id, icon, on, by) =>
      iconButton(`activity-pick-${id}`, `mods/tc-docs/${icon}.svg`, on, t, turn(by), `The month ${id}`, cornerIn(t));
    return v_flex()
      .py(FLOAT_ENDS)
      .child(
        h_flex()
          .h(ROW)
          .flex_none()
          .justify_between()
          .items_center()
          .child(step("before", "arrow-left", dayOf(this.start) > first, -1))
          .child(div().font_medium().child(monthWords(this.start)))
          .child(step("after", "arrow-right", this.start < monthStart(now), 1)),
      )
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
      id = `activity-pick-${day}`,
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
      edged = (el) => (isShown ? el.border_1().border_color(t.foreground).font_semibold() : el);
    if (!this.has(one))
      return face
        .text_color(mix(t.popover, t.dim, 0.5))
        .map(edged)
        .child(number);
    return face
      .cursor_pointer()
      .when(strong > 0, (el) => el.bg(mix(t.popover, t.finished, TINTS[strong])))
      .map(edged)
      .when(isToday, (el) => el.bg(t.foreground).text_color(t.background).font_semibold())
      .map(lights(t, id, { radius: cornerIn(t), color: t.hover, press: t.selected }))
      .on_click((_e, cx) => {
        this.setOpen(false, cx);
        this.calendar.pick(at, cx);
      })
      .child(number);
  }
}
