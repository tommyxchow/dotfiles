// Your requests by when you asked, newest first, for finding one by the hour you remember. Every one is in it, also what's over and what a card
// at the top of Home asks, under its day. A week of days stands over them: a press on one starts the list there, and what's older follows. The
// arrows beside the switch go a week at a time. A row and what it opens to are the list's own (home-asked.js).
//
// To change it: FIRST is how many it starts with, and STEP how many a press on "Show 50 more" adds.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { DAYS, daysAgo, longDay } from "./shared/format.js";
import { figures } from "./shared/figures.js";
import { ROW, TEXT, lookOf } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";

const WEEK = 7,
  FIRST = 25,
  STEP = 50,
  ONE_LINE = 92, // A day and its number fit beside each other in this much.
  TWO_LINES = 48; // How tall the days are where they don't.

export const midnight = (at) => new Date(at).setHours(0, 0, 0, 0);
// By the calendar, since a day the clocks change isn't 24 hours.
const daysFrom = (at, days) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};

// Where the list starts: a day you went back to, till you've been away from Home and look again, and today otherwise.
export class WayBack {
  constructor() {
    this.day = null;
    this.more = 0;
    this.look = null;
  }
  start(now, look) {
    if (this.day !== null && this.look !== look) this.go(null, look);
    return this.day ?? midnight(now);
  }
  go(day, look, more = 0) {
    this.day = day;
    this.look = look;
    this.more = more;
  }
}

// What the timeline shows of `asks`: `week`, the seven days up to a whole number of weeks ago, each { at, many, isPicked }, `days`, what's listed, each
// { at, many, asks }, and `next` how many more a press adds of the `left` ones. `back` and `on` are the newest day with anything in the
// week before this one or any before that, and in a later one, or null.
export function timelineOf(asks, way, look, now = Date.now()) {
  const from = way.start(now, look),
    today = midnight(now),
    end = daysFrom(today, -WEEK * Math.floor(Math.max(0, daysAgo(from, now)) / WEEK)),
    under = Map.groupBy(
      [...asks].sort((a, b) => b.asked - a.asked),
      ({ asked }) => Math.min(midnight(asked), today), // A clock that was set back.
    ),
    all = [...under.keys()],
    older = all.filter((at) => at <= from),
    many = older.reduce((sum, at) => sum + under.get(at).length, 0),
    upTo = (n, of) => (of - n <= 1 ? of : n),
    most = upTo(FIRST + way.more, many),
    days = [];
  let room = most;
  for (const at of older) {
    if (room <= 0) break;
    days.push({ at, many: under.get(at).length, asks: under.get(at).slice(0, room) });
    room -= days.at(-1).asks.length;
  }
  const left = many - most,
    first = daysFrom(end, 1 - WEEK),
    later = all.filter((at) => at > end);
  return {
    week: Array.from({ length: WEEK }, (_, i) => daysFrom(first, i)).map((at) => ({
      at,
      many: under.get(at)?.length ?? 0,
      isPicked: at === from,
    })),
    days,
    left,
    next: upTo(Math.min(STEP, left), left),
    end,
    back: all.find((at) => at < first) ?? null,
    on: end === today ? null : (later.find((at) => at <= daysFrom(end, WEEK)) ?? today),
  };
}

const nameOf = (at, now) => {
  const days = daysAgo(at, now);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : longDay(at);
};
const countOf = (many) => `${many} request${many === 1 ? "" : "s"}`;

// The seven days, the newest at the right as on a calendar.
export function weekOf(t, { week }, room, go, now = Date.now()) {
  const { corner, picked, over } = lookOf(t),
    isWide = room / WEEK >= ONE_LINE;
  return h_flex()
    .id("asked-week")
    .w_full()
    .flex_none()
    .gap(2)
    .children(
      week.map(({ at, many, isPicked }) => {
        const id = `asked-day-${daysAgo(at, now)}`,
          d = new Date(at),
          isToday = daysAgo(at, now) === 0,
          canGo = many > 0 || isToday;
        return (isWide ? h_flex().h(ROW).gap(6) : v_flex().h(TWO_LINES))
          .id(id)
          .flex_1()
          .min_w(0)
          .items_center()
          .justify_center()
          .rounded(corner)
          .text_size(TEXT)
          .whitespace_nowrap()
          .when(isPicked, (e) => e.bg(picked))
          .when(canGo && !isPicked, (e) =>
            e
              .cursor_pointer()
              .hover((s) => s.bg(over))
              .on_click((_e, cx) => go(at, cx)),
          )
          .map(tipOn(t, id, many ? `${longDay(at)}: ${countOf(many)}` : null))
          .child(
            div()
              .text_color(isPicked ? t.foreground : canGo ? t.muted : t.dim)
              .when(isPicked, (e) => e.font_medium())
              .child(isToday ? "Today" : `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`),
          )
          .children(many || !isWide ? [div().text_color(t.dim).child(figures(many, TEXT))] : []);
      }),
    );
}

// Beside the switch, where the board has its own. `back` is there while there's anything older, read or not.
export const weekArrows = (t, { back, on }, canReach, go, reach) =>
  h_flex()
    .gap(2)
    .children([
      iconButton(
        "asked-week-back",
        "mods/tc-docs/chevron-left.svg",
        back !== null || canReach,
        t,
        (cx) => (back !== null ? go(back, cx) : reach(cx)),
        "The week before",
      ),
      iconButton(
        "asked-week-on",
        "mods/tc-docs/chevron-right.svg",
        on !== null,
        t,
        (cx) => go(on, cx),
        "The week after",
      ),
    ]);

export const dayHead = (t, { at, many }, tall, now = Date.now()) =>
  h_flex()
    .id(`asked-on-${daysAgo(at, now)}`)
    .h(tall)
    .flex_none()
    .gap(8)
    .items_center()
    .child(div().font_medium().text_color(t.foreground).child(nameOf(at, now)))
    .child(div().text_color(t.dim).child(figures(many, TEXT)));
