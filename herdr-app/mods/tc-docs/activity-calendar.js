// Activity by the week and by the month, beside its days (activity-page.js). A week says what each day was about in a few plain words, with a strip
// of how busy its hours were at the right, or over them where there's no room. A press on a day's name goes to it, and one on its words, its arrow or its hours unfolds who worked when, side by side, with dots for what shipped, went wrong and was decided.
// activity-week.js and month-days.js work them out. A day's bars are one drawing with nothing to press in it, and what follows the pointer is a small view over it.

import { madeOn } from "./shared/made-for-you.js";
import { div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { settings } from "herdr";
import { dayOf } from "./shared/activity.js";
import { ENDED_MS, kindColor, kindIcon } from "./shared/activity-view.js";
import { running } from "./shared/asked-now.js";
import { switchPx, switcher } from "./shared/buttons.js";
import { clock, count, duration, longDay } from "./shared/format.js";
import { CardParts, HoverCards } from "./shared/hover-card.js";
import { called, isHq } from "./shared/session-name.js";
import { textPx, wordLines } from "./shared/lines.js";
import { onLineOf } from "./home-parts.js";
import { ICON, ROW, TEXT, lookOf, mix, typeSize, textStyle, SMALL_TALL, WORDS_TALL, distance } from "./shared/look.js";
import { foldArrow, lit, lights, more, shy } from "./shared/motion.js";
import { isHere, only } from "./shared/projects.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { bar, fainter } from "./shared/skeleton.js";
import { job } from "./shared/stalls.js";
import { boxes } from "./shared/shapes.js";
import { fitting, lengthsOf } from "./shared/short-title.js";
import { tipOn } from "./shared/tip.js";
import { docsOn } from "./shared/today.js";
import { Waits } from "./shared/waits.js";
import { shownStatus } from "./shared/waiting.js";
import { capital } from "./shared/decision.js";
import { MONTH_MOST, Month } from "./activity-month.js";
import { Dates, datesPx, daysWithFile } from "./activity-dates.js";
import { RECAP, RecapMenu, recapPx } from "./activity-recap.js";
import { monthStart, weeksNow, youngWords } from "./month-days.js";
import {
  BAR,
  DAYS,
  DOT,
  begunIn,
  countsOf,
  dayIn,
  later,
  midnight,
  nameOf,
  stripOf,
  under,
  weekOf,
} from "./activity-week.js";
import { pretty } from "./shared/pretty.js";

// From the page's name to the date under it, in Day, Week and Month alike, so nothing at the top moves from one to the next.
export const headGap = (tight) => (tight ? distance.blocks : distance.groups);

// How Activity shows what happened. It opens on the days, and what you picked stays until Docs is loaded again.
const VIEWS = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];
export const isView = (id) => VIEWS.some((view) => view.id === id);
// Whether the title, the search's icon and the switch have room side by side on a page this narrow.
export const titleFits = (column) => textPx("Activity", typeSize.shortTitle) + 12 + 28 + 8 + viewsPx() <= column;
export const viewsPx = () => switchPx(VIEWS.map(({ label }) => label));

const SMALL = typeSize.small,
  MINUTE = 60_000,
  DAY = 24 * 60 * MINUTE;
const PAD = 40,
  PAD_TIGHT = 24;
const LABEL = 112,
  NARROW = 520; // Less than this, and a day's name is over its words and not beside them.
const LEAD = typeSize.summary, // What a day was about, and how tall a line of it is. Then the same of the things under it, and of its count.
  LEAD_LINE = 23,
  THING_LINE = 20,
  COUNT_LINE = 18,
  LEAD_MOST = 2, // Lines.
  THINGS = 2;
// A day's hours at the right of its words: how wide each is, with the space after it, and how tall. A panel this wide has room for both.
const HOUR = 6,
  HOUR_GAP = 1,
  HOUR_TALL = 10,
  HOURS_WIDE = 24 * HOUR - HOUR_GAP,
  BESIDE = 24,
  BOTH_FROM = 620;
const STRIP = 5,
  OVER = 18, // From the strip to the words.
  UNDER = 26, // And from those to the next day's strip.
  REACH = 8; // How far the highlight goes past the words.
const STRENGTH = [0.06, 0.14, 0.24, 0.37, 0.52], // An hour's, from nobody at work to the most.
  AHEAD = 0.035;
const NAME_LEAST = 52; // Less of a name that's cut than this says nothing, and the card has it.
const HOUR_LEAST = 40; // How much room an hour's name needs.
const KEY_ROOM = 230; // What the month's key and a gap before it take beside the date.
const HEAD = 24; // The hours, or the names of the weekdays.
const LINES_MOST = 6, // In a card.
  LINES = 14; // Of a day, before names are cut.
// One dot for those that would lie over each other, since where a drawing covers itself it's left empty.
const apart = (dots) => {
  const last = new Map();
  return [...dots]
    .sort((a, b) => a.left - b.left)
    .filter(({ left, top }) => left - (last.get(top) ?? -Infinity) >= DOT && last.set(top, left));
};
// Drawn over the highlight too, where a color mixed for the page would be lost.
const seeThrough = (color, share) =>
  `${color}${Math.round(share * 255)
    .toString(16)
    .padStart(2, "0")}`;
const hourWords = (hour) => clock(new Date(2026, 0, 1, hour).getTime()).replace(":00", "");
// What the small month knows of Activity. With a project picked, what was kept of a day the log hasn't read says whether that's in it.
const daysOf = (calendar) => ({
  from: () => [calendar.page.told(calendar.page.log), calendar.page.log.more, only()],
  known() {
    const { page } = calendar,
      { log } = page;
    return { days: page.daysKnown(), since: !log.ready ? Infinity : log.more ? log.since : 0 };
  },
  files: () => daysWithFile(),
  has(day) {
    const kept = only() ? calendar.month.recall()[day] : null;
    return !kept || Object.keys(kept.by).some((project) => isHere(project));
  },
  shades(weeks) {
    calendar.month.recall();
    return calendar.month.isCounted() ? calendar.month.shades(weeks) : () => 0;
  },
  says: (day) => calendar.month.greenOf(day),
});

export class Calendar {
  // `page` is the ActivityPage it's part of, which has the log, the views and what a press goes through.
  constructor(page, cx) {
    this.page = page;
    this.id = "activity"; // For the control that says when (activity-dates.js), as is `days`.
    this.days = daysOf(this);
    this.dates = new Dates(this, cx);
    this.recap = new RecapMenu(
      { days: this.days, shown: () => this.daysShown(), failed: (cx) => this.recapFailed(cx) },
      cx,
    );
    this.recapFailed = (_cx) => {}; // The page's own, which says so (main.js).
    this.view = "day";
    this.end = null; // Midnight the last day of the week starts at, or null for today.
    this.month = new Month(this);
    this.scroll = ScrollHandle.new();
    this.waits = new Waits();
    this.keyed = null; // The day the arrow keys are on.
    this.places = new Map(); // Where each day drawn is among what scrolls.
    this.cards = new HoverCards();
    this.cards.redraw = () => page.onPage(() => {});
    this.opened = null; // The day whose sessions show.
    this.near = new Map(); // By day: the bars the pointer was on last.
    this.said = new Map(); // By day: its words as lines.
    this.laid = new Map(); // By day: where its bars go, for the one that's open, and one on its way shut.
    this.stamp = 0;
    this.at = null; // Where it goes, from the page's last draw, whichever view that had.
  }

  // The switch, at the same spot in every view.
  switch(t) {
    return switcher("activity-view", VIEWS, this.view, t, (id, cx) => {
      this.show(id);
      cx.notify();
    });
  }
  show(id) {
    if (id !== this.view) this.page.stopDay();
    this.view = id;
    this.cards.reset();
    this.near.clear();
    this.opened = this.keyed = null;
    this.scroll.scroll_to_item(0);
    if (this.page.log.ready) this.work();
  }
  // For a page that moved: the view it had, at the day, the week or the month it was on.
  goOn(view, from, cx) {
    this.show(view);
    if (from === null) return;
    if (view === "day") return this.page.goDay(from, cx);
    if (view === "week") return this.turnTo(from, cx);
    this.month.start = from;
    this.work();
  }
  // Works out what the view shows, at the press or in a timer of its own and never in a draw: Herdr cuts a draw off at 50ms, and one that
  // had this to do on a busy PC would never be whole.
  work() {
    job("Activity's days", () => this.working()); // So the log names it, even one that Herdr stopped.
  }
  working() {
    if (this.view === "month") this.month.days();
    if (this.view !== "week") return;
    const { days } = this.week();
    if (this.at)
      for (const day of days) {
        this.say(day, this.at);
        if (day.day !== this.opened) continue;
        if (this.said.get(day.day).opens) this.lay(day, this.at);
        else this.opened = null; // Nothing of the project picked ran that day, so there'd be nothing to close it by.
      }
    const shown = new Set(days.map(({ day }) => day));
    for (const kept of [this.said, this.laid]) for (const day of kept.keys()) if (!shown.has(day)) kept.delete(day);
  }
  // What the last of that came to, and it's asked for again where the log has gone on since.
  worked(cx, made, fresh) {
    if (!fresh && !this.asked) {
      this.asked = true;
      cx.timer.after(0, (cx) => {
        this.asked = false;
        this.work();
        cx.notify();
      });
    }
    return made;
  }

  // ---- what it says

  // The same week as long as nothing it's from has changed. A session at work grows by the minute.
  weekFrom() {
    const { log } = this.page,
      told = this.page.told(),
      at = Date.now(),
      now = at - (at % MINUTE),
      end = this.end ?? midnight(at),
      // From the terminals and not from what Home last heard, which nobody keeps up while Activity is on screen.
      crew = [...running()]
        .filter(([, k]) => shownStatus(k) === "working" && !isHq(k))
        // One just opened has no title yet, so it goes by its program's name.
        .map(([by, { program, created_ms: born = 0, status_ms: since = 0 }]) => ({
          by: by || program.name || "Session",
          born,
          since,
        }));
    return {
      told,
      at,
      now,
      end,
      crew,
      from: [
        log.closes,
        log.since,
        log.summaries,
        told,
        end,
        only(),
        now,
        crew.map(({ by, born, since }) => `${by}/${born}/${since}`).join(),
      ],
    };
  }
  isMade = ({ from }) => Boolean(this.made?.from.every((one, i) => one === from[i]));
  week() {
    const now = this.weekFrom();
    if (this.isMade(now)) return this.made;
    const { log } = this.page,
      ours = (list) => this.page.ours(list),
      { told, at, end, crew, from } = now,
      came = this.month.days(), // So a day says the same in both.
      read = ours(log.entries.filter(({ kind }) => kind === "read")),
      began = dayOf(log.entries.reduce((first, { at }) => Math.min(first, at), at)),
      { days } = weekOf({
        closes: ours(log.closes),
        entries: ours(log.entries),
        stories: ours(told.stories),
        decisions: ours(told.single).filter(({ kind }) => kind === "decided"),
        running: ours(crew),
        since: log.since,
        end,
        now: at,
      });
    return (this.made = {
      from,
      now: now.now,
      end,
      days: days.map((day) => ({
        ...{ says: "", things: [], shipped: 0, wrong: 0, isLogged: log.more || day.day >= began },
        ...came.get(day.day),
        ...day,
        made: madeOn(day.start)?.made.length ?? 0,
        docs: docsOn(read, day.start).length,
      })),
    });
  }
  // A day's words as lines, and how tall they make it.
  widthOf = ({ room, narrow }) => room - (narrow ? 0 : LABEL);
  wordsOf = (at) => this.widthOf(at) - (at.beside ? HOURS_WIDE + BESIDE : 0);
  isDone = (was, day, at) => was?.of === day && was.room === at.room;
  say(day, at) {
    const was = this.said.get(day.day),
      wide = this.wordsOf(at),
      first = at.beside ? distance.blocks : OVER;
    if (this.isDone(was, day, at)) return was;
    const any = day.bars.length > 0 || day.loose.length > 0 || Boolean(day.says),
      lead = wordLines(
        day.says || (any ? "Nothing shipped" : day.isLogged ? "Nothing ran" : "Nothing was logged yet"),
        LEAD,
        wide - ICON - 12,
        at.narrow || at.beside ? LEAD_MOST + 1 : LEAD_MOST,
      ),
      whole = day.things.slice(0, THINGS),
      // Ends where a phrase does, and anywhere when that's still too long, or a link would run on under the hours.
      things = whole.map((title) => wordLines(fitting(lengthsOf({ kind: "shipped" }, title), wide), TEXT, wide, 1)[0]),
      counts = countsOf(day),
      one = {
        of: day,
        room: at.room,
        lead,
        things,
        counts,
        quiet: !day.says,
        goes: any,
        opens: day.bars.length > 0 || day.loose.length > 0,
        // What a tooltip says whole. The rest is right there already.
        cut: [
          [lead.at(-1).endsWith("…"), day.says],
          ...things.map((words, i) => [words !== whole[i], whole[i]]),
        ].flatMap(([isCut, words]) => (isCut ? [words] : [])),
        over: first + (at.narrow ? LEAD_LINE : 0),
      };
    one.tall =
      one.over +
      lead.length * LEAD_LINE +
      (things.length ? 3 + things.length * THING_LINE : 0) +
      (counts ? 3 + COUNT_LINE : 0) +
      UNDER;
    if (!at.narrow) one.tall = Math.max(one.tall, first + LEAD_LINE + COUNT_LINE + UNDER);
    this.said.set(day.day, one);
    return one;
  }
  // Where a day's bars go, and a number that changes only when they do, so they aren't drawn again for nothing.
  lay(day, at) {
    const was = this.laid.get(day.day),
      wide = this.widthOf(at);
    if (this.isDone(was, day, at)) return was;
    const all = dayIn(day, { wide, most: LINES, px: (name) => textPx(called(name), SMALL), now: this.made.now }),
      is = JSON.stringify([
        wide,
        all.tall,
        all.bars.map(({ id, by, left, right, top, named, live, story, dots }) => [
          id,
          by,
          left,
          right,
          top,
          named.left,
          named.room,
          live,
          story?.title,
          dots.map(({ kind, left }) => `${kind}${left}`),
        ]),
        all.dots.map(({ kind, left }) => `${kind}${left}`),
      ]),
      one = { ...all, of: day, room: at.room, is, stamp: was?.is === is ? was.stamp : ++this.stamp };
    this.laid.set(day.day, one);
    return one;
  }
  // Shows a day's sessions under its words, in the place of the one that was open.
  unfold(t, day, cx) {
    const was = this.opened,
      open = was !== day;
    this.opened = open ? day : null;
    this.cards.reset();
    this.near.clear();
    this.work();
    if (was && open) t.motion.fold(`activity-ran-${was}`, false, cx);
    t.motion.fold(`activity-ran-${day}`, open, cx);
    cx.notify();
  }

  // ---- where it goes

  // Reads as far back as `at` first, so what's there never fills in under the pointer.
  async reach(at, cx) {
    const { log } = this.page;
    if (log.ready && (!log.more || log.since <= at)) return;
    // In one go, since each time it's read all of it is worked out anew. A day with nothing in it has no file, so this is enough.
    const days = Math.max(log.days, Math.round((midnight(Date.now()) - midnight(at)) / DAY) + 1);
    await log.load(cx, days);
  }
  turn(by, cx) {
    if (this.view === "day") return this.page.goDay(later(this.page.shownDay(), by), cx);
    if (this.view === "month") {
      this.month.turn(by);
      this.cards.reset();
      this.work();
      cx.notify();
      return;
    }
    this.turnTo(later(this.end ?? midnight(Date.now()), by * DAYS), cx);
  }
  turnTo(end, cx) {
    // Herdr can end a task partway on a busy PC, and then it never says it's done, so a press after a while goes ahead.
    if (this.turning && Date.now() - this.turning < ENDED_MS) return;
    const began = (this.turning = Date.now());
    cx.spawn(async (cx) => {
      try {
        await this.reach(later(end, 1 - DAYS), cx);
        if (this.turning === began) this.toWeek(end >= midnight(Date.now()) ? null : end);
      } finally {
        if (this.turning === began) this.turning = null;
      }
      cx.notify();
    });
  }
  toWeek(end) {
    this.end = end;
    this.cards.reset();
    this.near.clear();
    this.opened = this.keyed = null;
    this.work();
  }
  // Back to today, and to the week or the month it's in.
  home(cx) {
    if (this.view === "day") return this.page.goDay(Date.now(), cx);
    if (this.view === "week") {
      this.turning = null; // This week is always read, and one an arrow is still reading for isn't wanted any more.
      this.toWeek(null);
      return cx.notify();
    }
    this.month.start = null;
    this.turn(0, cx);
  }
  // A day in the small month. A kind you picked stays picked where you were on a day already.
  pick(at, cx) {
    if (this.view === "day" && !this.page.query) this.page.goDay(at, cx);
    else this.open(at, cx);
  }
  // A day of its own, at the top of the page.
  open(at, cx) {
    this.page.toDay(at, cx);
  }
  press(it) {
    const { story } = it;
    if (!story) return;
    this.page.onPage((cx) => {
      // The log can have gone on since this was drawn, and then each story is a new one.
      const now = this.page.told().stories.find(({ id }) => id === story.id) ?? story;
      this.show("day");
      this.page.toStory(now, cx);
    });
  }

  // ---- drawing

  // `layout` is as the page's own draw has it, with `width`, all the room there is.
  sized(layout, most) {
    const { tight, width } = layout,
      narrow = width < NARROW,
      pad = tight || narrow ? PAD_TIGHT : PAD,
      room = Math.min(width - 2 * pad, most);
    return { ...layout, narrow, room, side: Math.max(pad, Math.floor((width - room) / 2)) };
  }
  // The page's own draw says it each time, so the week is laid out at the press that asks for it. A week stands in the page's own column, under its name.
  size(layout) {
    const { left, column } = layout;
    this.at = { ...layout, narrow: column < NARROW, beside: column >= BOTH_FROM, room: column, side: left };
  }
  draw(t, layout, { shows, away }, cx) {
    const { left, column, tight, top } = layout,
      month = this.view === "month",
      at = month ? this.sized(layout, MONTH_MOST) : this.at,
      { room } = at;
    if (month) this.month.fill(cx);
    else this.tick(cx, () => shows() && !away);
    const { over, rows, waits = false } = month ? this.month.draw(t, at, cx) : this.drawWeek(t, at, cx);
    this.waits.look(waits, cx);
    return v_flex()
      .size_full()
      .child(
        v_flex()
          .flex_none()
          .pl(left)
          .pt(top)
          .child(
            v_flex()
              .w(column)
              .gap(headGap(tight))
              .child(this.page.title(t, layout))
              .child(this.bar(t, layout, cx)),
          ),
      )
      .child(
        div()
          .relative()
          .flex_none()
          .h(HEAD)
          .mt(tight ? distance.next : distance.groups)
          .ml(at.side)
          .w(room)
          .children(over),
      )
      .child(
        this.waits.over(
          "activity-calendar-wait",
          div()
            .relative()
            .flex_1()
            .min_h(0)
            .child(
              v_flex()
                .id("activity-calendar")
                .size_full()
                .overflow_y_scroll()
                .track_scroll(this.scroll)
                .on_scroll_wheel((_e, cx) => this.cards.hide(cx))
                .pl(at.side)
                .children(rows)
                .child(div().h(48).flex_none()), // Padding on what scrolls would count twice.
            )
            .children(scrollBar(t, "activity-calendar", this.scroll)),
          () => weekBars(t, at),
        ),
      );
  }

  // The line at now and the bars of who's at work go on once a minute, only while they're in sight.
  tick(cx, seen) {
    if (this.ticking) return;
    this.ticking = true;
    cx.timer.after(MINUTE - (Date.now() % MINUTE) + 50, (cx) => {
      this.ticking = false;
      if (this.view === "week" && seen()) cx.notify();
    });
  }

  // What's shown and the way to what's before and after it, at one spot in every view, what the month's green means, and the way to a recap.
  bar(t, { column }, cx) {
    const keyed = this.view === "month" && column >= datesPx(column) + KEY_ROOM + recapPx();
    return h_flex()
      .w(column)
      .justify_between()
      .items_center()
      .child(this.dates.draw(t, column, cx))
      .child(
        h_flex()
          .flex_none()
          .gap(distance.groups)
          .mr(-distance.side) // Its arrow ends where the page does.
          .items_center()
          .children(keyed ? [this.month.key(t)].flat().filter(Boolean) : [])
          .child(this.recap.control(t, RECAP, "right", cx)),
      );
  }
  // Instead of the month's name, where it shows the end of the one before too.
  words(_at, short) {
    return this.view === "month" && this.month.isRecent() ? youngWords(Date.now(), short) : null;
  }
  // The days on screen, for a recap of them.
  daysShown() {
    const at = this.shownAt(),
      today = dayOf(Date.now());
    if (this.isAll || (this.view === "day" && dayOf(at) === today)) return null; // Today has its own page.
    const of = (says, from, to) => ({ says, from: dayOf(from), to: dayOf(to) > today ? today : dayOf(to) });
    if (this.view === "month" && this.month.isRecent())
      return of("The weeks shown", weeksNow(Date.now())[0][0].at, Date.now());
    if (this.view === "month") return of("The month shown", at, later(monthStart(at, 1), -1));
    return this.view === "week" ? of("The week shown", later(at, 1 - DAYS), at) : of("The day shown", at, at);
  }
  // The day shown, or the last one of the week, or the first of the month.
  shownAt() {
    const now = Date.now();
    if (this.view === "month") return this.month.start ?? monthStart(now);
    return this.view === "week" ? (this.end ?? midnight(now)) : this.page.shownDay();
  }
  get isAll() {
    return this.view === "day" && Boolean(this.page.hits);
  }
  // Which of the two arrows has somewhere to go.
  steps() {
    const { view, page } = this;
    if (view === "day") return page.steps();
    return {
      before:
        this.earliest(view === "month") < (view === "month" ? this.shownAt() : later(this.shownAt(), 1 - DAYS)) ||
        (view === "week" && page.log.more),
      after: (view === "month" ? this.month.start : this.end) !== null,
    };
  }
  // When the first thing it could show happened.
  earliest(month) {
    if (!month) return this.page.log.closes.reduce((first, { at }) => Math.min(first, at), Infinity);
    let first = null;
    for (const days of [this.month.commits(), this.month.came?.days ?? []])
      for (const [day] of days) if (first === null || day < first) first = day;
    return first ? new Date(`${first}T00:00`).getTime() : Infinity;
  }

  drawWeek(t, at, cx) {
    const made = this.worked(
      cx,
      this.made,
      this.isMade(this.weekFrom()) &&
        this.made.days.every(
          (day) =>
            this.isDone(this.said.get(day.day), day, at) &&
            (day.day !== this.opened || this.isDone(this.laid.get(day.day), day, at)),
        ),
    );
    this.places.clear();
    if (!made?.days.every(({ day }) => this.said.has(day))) return { over: [], rows: [], waits: true };
    const { days, now } = made,
      side = at.narrow ? 0 : LABEL,
      wide = this.widthOf(at);
    if (days.every((day) => this.said.get(day.day).quiet && !this.said.get(day.day).opens))
      return {
        over: [],
        rows: [
          div()
            .text_size(typeSize.lead)
            .text_color(t.muted)
            .child(pretty(`Nothing ran ${only() ? `in ${only()} ` : ""}in these seven days.`)),
        ],
      };
    this.theme = t; // For a key, which comes with none.
    const { beside } = at,
      hoursAt = at.room - HOURS_WIDE,
      today = midnight(Date.now()),
      under = new Map(),
      rows = days.flatMap((day) => {
        const said = this.said.get(day.day),
          id = `activity-ran-${day.day}`,
          open = this.opened === day.day,
          keyed = this.keyed === day.day,
          press = (cx) => {
            this.keyed = null; // Your pointer is on it now.
            this.unfold(t, day.day, cx);
          }, // The page moves what unfolds, and not the row.
          strip = stripOf(day, now),
          name = nameOf(day.start, today);
        const ran = t.motion.folded(id, open && this.laid.has(day.day), () => this.ran(t, day, { side, wide, now }));
        under.set(day.day, ran.length);
        return [
          div()
            .relative()
            .flex_none()
            .w(at.room)
            .h(said.tall)
            .child(
              this.page.views.row(
                t,
                `week-${day.day}`,
                (t) => this.day(t, day, said, strip, { ...at, side, wide, hoursAt, open, keyed, press, name }),
                {
                  look: JSON.stringify([
                    said.over, // A page made narrower draws once with the old one, and the words can come out the same.
                    said.lead,
                    said.things,
                    said.counts,
                    said.goes,
                    said.opens,
                    said.cut,
                    strip,
                    at.room,
                    open,
                    keyed,
                    name,
                  ]),
                  tall: said.tall,
                },
              ),
            )
            .when(beside && said.opens, (el) =>
              el.child(
                this.page.views.part(
                  t,
                  `week-${day.day}-hour`,
                  (t) =>
                    this.hourTips(t, day, now)
                      .cursor_pointer()
                      .on_click(() => this.page.onPage((cx) => press(cx))),
                  div().absolute().left(hoursAt).top(said.over).w(HOURS_WIDE).h(LEAD_LINE),
                  {
                    // By what they say: an hour can have more in it and be no step busier.
                    look: `${begunIn(day.start, now)} ${day.ran}`,
                    alone: true, // There's nothing to see in it, and seven days of them were too much for the page's own first draw.
                  },
                ),
              ),
            ),
          ...ran,
        ];
      });
    // What's open stands between the days.
    let place = 0;
    for (const { day } of days) {
      this.places.set(day, place);
      place += 1 + under.get(day);
    }
    return {
      over: beside
        ? this.hours(t, { side: hoursAt, wide: 24 * HOUR, every: 12 })
        : this.hours(t, { side, wide, every: 6 }),
      rows,
    };
  }
  // Resting on an hour says how many sessions ran in it. They're all there from the start: one made as the pointer came would miss a pointer
  // that stops on it, since Herdr says nothing of one that holds still.
  hourTips(t, day, now) {
    const begun = begunIn(day.start, now);
    return div()
      .id(`hours-${day.day}`)
      .relative()
      .size_full()
      .children(
        Array.from({ length: 24 }, (_, hour) => {
          const id = `hour-${day.day}-${hour}`,
            ran = day.ran[hour],
            ahead = hour >= begun;
          return div()
            .id(id)
            .absolute()
            .left(hour * HOUR)
            .top(0)
            .w(HOUR)
            .h(LEAD_LINE)
            .map(
              tipOn(t, id, {
                title: `${hourWords(hour)} to ${hourWords((hour + 1) % 24)}`,
                under: ahead ? "Still to come" : ran ? `${count(ran, "session")} ran` : "Nothing ran",
              }),
            );
        }),
      );
  }
  // The arrows go from day to day, Enter goes to the one they're on and Space unfolds it, while the page has the keyboard. Says whether it was one
  // of those.
  key({ key: plain, keystroke = plain, is_held: isHeld }, cx) {
    const key = keystroke; // With what's held down beside it, so Ctrl and an arrow is another's.
    if (this.view !== "week" || !this.made) return false;
    const { days } = this.made,
      on = days.findIndex(({ day }) => day === this.keyed);
    if (key === "enter" || key === "space") {
      if (on < 0 || !this.said.get(this.keyed)?.[key === "enter" ? "goes" : "opens"]) return false;
      if (isHeld) return true;
      if (key === "enter") this.open(days[on].start, cx);
      else this.unfold(this.theme, this.keyed, cx);
      return true;
    }
    if (key !== "up" && key !== "down") return false;
    const next = on < 0 ? (key === "down" ? 0 : days.length - 1) : on + (key === "down" ? 1 : -1);
    if (!days[next]) return on >= 0;
    if (!this.places.has(days[next].day)) return false; // Nothing is drawn yet, or nothing ran.
    this.keyed = days[next].day;
    this.scroll.scroll_to_item(this.places.get(this.keyed));
    return true;
  }
  // The names of the hours, and over the line at now a pill with the time.
  hours(t, { side, wide, every, line = null, now = undefined }) {
    const px = wide / 24,
      pill = line === null ? "" : clock(now),
      pillPx = textPx(pill, SMALL) + 14,
      pillAt = line === null ? 0 : Math.max(0, Math.min(line - pillPx / 2, wide - pillPx));
    return [
      ...Array.from({ length: 24 / every }, (_, i) => i * every)
        .filter((hour) => line === null || hour * px + 34 < pillAt || hour * px > pillAt + pillPx)
        .map((hour) =>
          div()
            .absolute()
            .left(side + Math.round(hour * px))
            .top(4)
            .text_size(SMALL)
            .line_height(SMALL_TALL)
            .text_color(t.dim)
            .whitespace_nowrap()
            .child(hourWords(hour)),
        ),
      ...(line === null
        ? []
        : [
            h_flex()
              .absolute()
              .left(side + pillAt)
              .top(2)
              .w(pillPx)
              .h(18)
              .justify_center()
              .items_center()
              .rounded_full()
              .bg(t.foreground)
              .text_color(t.background)
              .text_size(SMALL)
              .map(textStyle.emphasis)
              .child(pill),
          ]),
    ];
  }
  // A day at rest: its strip, its name, and what it was about.
  day(t, { day, start }, said, strip, { side, wide, room, narrow, beside, hoursAt, open, keyed, press, name }) {
    const { lead, things, counts, quiet, goes, opens, cut, over, tall } = said,
      id = `activity-day-${day}`,
      to = `activity-to-${day}`,
      px = (hour) => Math.round((hour * wide) / 24),
      // Beside the words each hour is a mark of its own, and over them they run on in one line.
      marks = ({ from, to }) =>
        beside
          ? Array.from({ length: to - from }, (_, i) => ({
              ...{ x: hoursAt + (from + i) * HOUR, y: over + (LEAD_LINE - HOUR_TALL) / 2 },
              ...{ w: HOUR - HOUR_GAP, h: HOUR_TALL, r: 1 },
            }))
          : [{ x: side + px(from), y: 0, w: px(to) - px(from), h: STRIP }],
      line = (words, size, tall, color) =>
        div().text_size(size).line_height(`${tall}px`).text_color(color).whitespace_nowrap().child(words);
    const words = v_flex()
      .absolute()
      .left(side - REACH)
      .top(over - distance.ends)
      // Only what a press on it goes by: the hours beside it do something else.
      .w(wide + 2 * REACH - (beside ? HOURS_WIDE + BESIDE : 0))
      .px(REACH)
      .when(keyed, (el) => el.bg(t.hover))
      .rounded(lookOf(t).corner)
      .py(distance.ends);
    return div()
      .relative()
      .w(room)
      .h(tall)
      .child(this.name(t, { day, start, name }, narrow, over))
      .child(
        (goes
          ? lit(t, to, words)
              .cursor_pointer()
              .on_click(() => this.page.onPage((cx) => (opens ? press(cx) : this.open(start, cx))))
          : words
        )
          // The strip beside them has a tooltip of its own.
          .child(
            v_flex()
              .relative()
              .w_full()
              .children(
                lead.map((words, i) =>
                  h_flex()
                    .h(LEAD_LINE)
                    .justify_between()
                    .items_center()
                    .child(line(words, LEAD, LEAD_LINE, quiet ? t.dim : t.foreground).when(!quiet, textStyle.label))
                    .when(opens && i === 0, (el) => el.child(this.arrow(t, id, open, press))),
                ),
              )
              .when(things.length > 0, (el) =>
                el.child(
                  v_flex()
                    .pt(distance.set)
                    .children(things.map((words) => line(words, TEXT, THING_LINE, t.muted))),
                ),
              )
              .when(Boolean(counts), (el) =>
                el.child(
                  div()
                    .pt(distance.set)
                    .child(line(counts, SMALL, COUNT_LINE, t.dim)),
                ),
              )
              .map(tipOn(t, to, cut.join("\n"))),
          ),
      )
      .children(
        [null, ...STRENGTH.keys()].flatMap((level) => {
          const some = strip.filter((piece) => piece.level === level);
          return some.length
            ? [boxes(some.flatMap(marks), seeThrough(t.foreground, level === null ? AHEAD : STRENGTH[level]))]
            : [];
        }),
      );
  }
  // It does something else than the words it's in, so it's a button of its own, as tall as a target needs and no taller than its line looks.
  arrow(t, id, open, press) {
    return lit(t, id, h_flex(), more(t))
      .size(ROW)
      .mr(-(ROW - ICON) / 2)
      .flex_none()
      .justify_center()
      .items_center()
      .cursor_pointer()
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.page.onPage((cx) => press(cx));
      })
      .map(tipOn(t, id, open ? "Hide who worked when" : "Show who worked when"))
      .child(foldArrow(t, id, open).text_color(lookOf(t).faint));
  }
  name(t, { day, start, name }, narrow, over) {
    const [month, number] = longDay(start).split(", ")[1].split(" ");
    return lit(t, `activity-on-${day}`, narrow ? h_flex().gap(distance.next).items_baseline() : v_flex())
      .absolute()
      .left(-distance.side)
      .top(narrow ? over - LEAD_LINE - 7 : over - distance.ends)
      .px(distance.side)
      .py(narrow ? 1 : distance.ends)
      .cursor_pointer()
      .on_click(() => this.page.onPage((cx) => this.open(start, cx)))
      .child(
        div()
          .text_size(typeSize.lead)
          .line_height(`${LEAD_LINE}px`)
          .map(textStyle.section)
          .whitespace_nowrap()
          .text_color(t.foreground)
          .child(name),
      )
      .child(
        div()
          .text_size(SMALL)
          .line_height(WORDS_TALL)
          .text_color(t.dim)
          .whitespace_nowrap()
          .child(`${month.slice(0, 3)} ${number}`)
          .map((el) =>
            narrow
              ? onLineOf(el, { size: typeSize.lead, tall: LEAD_LINE }, { size: SMALL, tall: parseFloat(WORDS_TALL) })
              : el,
          ),
      );
  }
  // The day that's open: the hours again, its sessions, and what the dots are. Nothing where it still closes after its week has gone.
  ran(t, day, { side, wide, now }) {
    const laid = this.laid.get(day.day);
    if (!laid) return [];
    const px = wide / 24,
      every = [1, 2, 3, 6].find((n) => n * px >= HOUR_LEAST) ?? 12,
      grid = Array.from({ length: 24 / every }, (_, i) => Math.round(i * every * px)),
      line = isToday(day) ? laid.x(now) : null,
      id = `week-${day.day}`;
    return [
      v_flex()
        .w(side + wide)
        .pb(UNDER + 4)
        .child(div().relative().h(HEAD).children(this.hours(t, { side, wide, every, line, now })))
        .child(
          div()
            .relative()
            .h(Math.max(laid.tall, side ? 3 * COUNT_LINE + 8 : 0))
            .child(
              this.page.views.row(t, `${id}-ran`, (t) => this.bars(t, laid, { side, wide, grid, line }), {
                look: [laid.stamp, side, every, line].join("|"),
                tall: laid.tall,
                alone: true, // A day can have sixty sessions.
              }),
            )
            .when(side > 0, (el) => el.child(legend(t, v_flex().absolute().left(0).top(8))))
            .child(
              this.page.views.part(
                t,
                `${id}-over`,
                (t) => this.pointed(t, day, laid, wide),
                div().absolute().left(side).top(0).w(wide).h(laid.tall),
                { look: String(laid.stamp) },
              ),
            ),
        )
        .when(!side, (el) => el.child(legend(t, h_flex().gap(distance.groups).pt(distance.next)))),
    ];
  }

  // A day's bars and names, which nothing in it changes.
  bars(t, { bars, dots, tall }, { side, wide, grid, line }) {
    const rule = lookOf(t).rule,
      bar = ({ left, right, top }) => ({ x: left, y: top, w: right - left, h: BAR, r: 4 }),
      // One that goes on past midnight has square corners there. A drawing is left empty where it covers itself, so they're one of their own.
      cuts = (some) =>
        some.flatMap(({ left, right, top, cutLeft, cutRight }) => [
          ...(cutLeft ? [{ x: left, y: top, w: 4, h: BAR }] : []),
          ...(cutRight ? [{ x: Math.max(left, right - 4), y: top, w: 4, h: BAR }] : []),
        ]),
      plain = mix(t.background, t.foreground, 0.2),
      working = mix(t.background, t.working, 0.36),
      name = mix(t.background, t.foreground, 0.86),
      all = [...dots, ...bars.flatMap(({ dots, top }) => dots.map((dot) => ({ ...dot, top: top + BAR - DOT - 1 })))],
      [live, over] = [bars.filter((one) => one.live), bars.filter((one) => !one.live)];
    const drawn = (some, fill) => (some.length ? [boxes(some, fill)] : []);
    return div()
      .relative()
      .w(side + wide)
      .h(tall)
      .child(div().absolute().left(0).right(0).top(0).h(1).bg(rule))
      .child(
        div()
          .absolute()
          .left(side)
          .top(0)
          .w(wide)
          .h(tall)
          .children(
            drawn(
              grid.map((x) => ({ x, y: 1, w: 1, h: tall - 1 })),
              mix(t.background, t.foreground, 0.05),
            ),
          )
          .children(drawn(over.map(bar), plain))
          .children(drawn(cuts(over), plain))
          .children(drawn(live.map(bar), working))
          .children(drawn(cuts(live), working))
          .children(
            bars
              .filter(({ named, by }) => named.room >= Math.min(NAME_LEAST, Math.floor(textPx(called(by), SMALL))))
              .map(({ by, story, left, right, top, named, name: px }) => {
                const inside = right - left >= px,
                  rest = right - left - px - 8;
                return h_flex()
                  .absolute()
                  .left(named.left)
                  .top(top)
                  .h(BAR - 1)
                  .w(Math.max(named.room, inside ? right - named.left - 4 : 0))
                  .gap(distance.next)
                  .items_center()
                  .text_size(SMALL)
                  .line_height(SMALL_TALL)
                  .child(div().min_w(0).truncate().map(textStyle.name).text_color(name).child(called(by)))
                  .when(inside && rest > 90 && Boolean(story?.title), (el) =>
                    el.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(story.title)),
                  );
              }),
          )
          .children(
            ["back", "shipped", "decided", "wrong"].flatMap((kind) =>
              drawn(
                apart(all.filter((dot) => (dot.back ? "back" : dot.kind) === kind)).map(({ left, top }) => ({
                  x: left,
                  y: top,
                  w: DOT,
                  h: DOT,
                  r: DOT / 2,
                })),
                kind === "back" ? t.muted : kindColor(t, kind), // Sent back is none of the three.
              ),
            ),
          )
          .when(line !== null, (el) => el.child(div().absolute().left(line).top(0).w(1).h(tall).bg(t.foreground))),
      );
  }

  // What follows the pointer over a day: only the bar it's on has an element, with its highlight, its card and its press. The one before stays
  // a while, or Herdr would never say that the pointer left it.
  pointed(t, { day }, laid, wide) {
    const ids = this.near.get(day) ?? [],
      all = [...laid.bars, ...laid.dots],
      items = ids.map((id) => all.find((one) => one.id === id)).filter(Boolean);
    return div()
      .id(`over-${day}`)
      .relative()
      .w(wide)
      .h(laid.tall)
      .on_mouse_move((e, cx) => {
        const { local_position: spot, pressed_button } = e;
        if (!spot || pressed_button) return;
        const zoom = settings().zoom ?? 1,
          it = under(laid, spot.x / zoom, spot.y / zoom),
          was = this.near.get(day) ?? [];
        if (!it || it.id === was[0]) return;
        this.near.set(day, [it.id, ...was.filter((id) => id !== it.id)].slice(0, 2));
        cx.notify();
      })
      .children(items.map((it) => this.spot(t, day, it)));
  }
  // Its cards open under it, or they'd cover the hours and the day's words.
  spot(t, day, it) {
    const id = `bar-${day}-${it.id}`,
      dot = it.left !== undefined && !it.named,
      goes = Boolean(it.story),
      [left, right] = dot
        ? [it.left - 6, it.left + DOT + 6]
        : [
            Math.min(it.left, it.named.left - 4),
            Math.max(it.right, it.named.room > 0 ? it.named.left + it.named.room : 0),
          ],
      [top, high] = dot ? [it.top - 5, DOT + 10] : [it.top, BAR];
    const el = div()
      .id(id)
      .w(right - left)
      .h(high)
      .rounded(4)
      .map(lights(t, id, { radius: 4, color: `${t.foreground}14`, press: `${t.foreground}24` }))
      .when(goes, (el) => el.cursor_pointer().on_click(() => this.press(it)));
    return div()
      .absolute()
      .left(left)
      .top(top)
      .child(this.cards.card(id, t, el, () => (dot ? dotCard(t, it) : barCard(t, it)), { below: true }));
  }
}

// The week before it's worked out: each day's name, its sentence, and what's under that, where they'll be.
const LEADS = [330, 280, 350, 260, 310, 290, 240];
const weekBars = (t, { side, narrow, beside, room }) =>
  v_flex()
    .pl(side)
    .children(
      LEADS.map((lead, i) =>
        fainter(h_flex(), i)
          .w(room)
          .pt(beside ? distance.blocks : OVER)
          .pb(UNDER)
          .items_start()
          .children(
            narrow
              ? []
              : [
                  div()
                    .w(LABEL)
                    .flex_none()
                    .child(bar(t, 64, typeSize.lead, LEAD_LINE)),
                ],
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(bar(t, lead, LEAD, LEAD_LINE))
              .child(bar(t, lead - 70, TEXT, THING_LINE))
              .child(bar(t, lead - 40, TEXT, THING_LINE))
              .child(bar(t, 180, SMALL, COUNT_LINE)),
          )
          .children(beside ? [bar(t, HOURS_WIDE, SMALL, LEAD_LINE).flex_none()] : []),
      ),
    );

const isToday = ({ start }) => start === midnight(Date.now());
const legend = (t, el) =>
  el
    .text_size(SMALL)
    .line_height(`${COUNT_LINE}px`)
    .text_color(t.dim)
    .children(
      [
        ["shipped", "Shipped"],
        ["wrong", "Went wrong"],
        ["decided", "You decided"],
      ].map(([kind, says]) =>
        h_flex()
          .gap(distance.icon)
          .items_center()
          .child(div().size(6).rounded_full().bg(kindColor(t, kind)))
          .child(says),
      ),
    );

// ---- the cards

const when = ({ from, to, known, live }) =>
  known
    ? `${clock(from)} to ${live ? "now" : clock(to)}, ${duration(to - from)}`
    : live
      ? "At work now"
      : from === to
        ? clock(to)
        : `${clock(from)} to ${clock(to)}`;
const head = (t, title, says) =>
  v_flex()
    .gap(distance.set)
    .child(div().map(textStyle.title).text_color(t.foreground).child(pretty(title)))
    .child(div().text_color(t.muted).child(pretty(says)));
const happened = (t, { kind, says, at, back }) =>
  h_flex()
    .gap(distance.next)
    .items_start()
    .child(
      h_flex()
        .h(18)
        .items_center()
        .child(back ? kindIcon(t, kind).text_color(t.muted) : kindIcon(t, kind)),
    )
    .child(
      div()
        .flex_1()
        .min_w(0)
        .child(pretty(capital(says))),
    )
    .child(div().flex_none().text_color(t.dim).child(clock(at)));
function things(t, marks) {
  const shown = [...marks].sort((a, b) => b.at - a.at),
    more = shown.length > LINES_MOST ? shown.length - LINES_MOST + 1 : 0,
    lines = more ? shown.slice(0, LINES_MOST - 1) : shown;
  return v_flex()
    .gap(distance.near)
    .children(lines.map((mark) => happened(t, mark)))
    .when(more > 0, (el) =>
      el.child(
        div()
          .pl(ICON + distance.next)
          .text_color(t.dim)
          .child(`${count(more, "thing")} before`),
      ),
    );
}
// A session's: what it was for, when it ran, and the last few things that came of it.
function barCard(t, it) {
  const { by, story, marks } = it,
    title = story?.title || called(by),
    said = new Set(marks.map(({ says }) => says));
  return new CardParts({
    top: head(t, title, story?.title ? `${called(by)}, ${when(it)}` : when(it)),
    body: [
      story?.says && !said.has(story.says) && div().text_color(t.foreground).child(pretty(story.says)),
      marks.length > 0 && things(t, marks),
    ],
  });
}
const WHAT = { shipped: "Shipped", wrong: "Went wrong", decided: "You decided" };
const dotCard = (t, { kind, says, at, by, also, back }) =>
  new CardParts({
    top: head(t, capital(says), [!back && WHAT[kind], by && called(by), clock(at)].filter(Boolean).join(", ")),
    body: [also.length > 0 && things(t, also)],
  });
