// Your requests by when you asked, newest first, for finding one by the hour you remember. Every one is in it, also what's over and what a card
// at the top of Home asks, under its day. The date in the heading, which is Activity's own control, says at which day the list starts, and what's older
// follows (asked-dates.js). A row and what it opens to are the list's own (home-asked.js).
//
// To change it: FIRST is how many it starts with, and STEP how many a press on "Show 50 more" adds.

import { div } from "gpui-kit";
import { h_flex, v_virtual_list } from "gpui-base";
import { settings } from "herdr";
import { daysAgo, longDay } from "./shared/format.js";
import { figures } from "./shared/figures.js";
import { TEXT, textStyle, distance } from "./shared/look.js";

const FIRST = 25,
  STEP = 50;

export const midnight = (at) => new Date(at).setHours(0, 0, 0, 0);
// By the calendar, since a day the clocks change isn't 24 hours.
export const daysFrom = (at, days) => {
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

// What the timeline shows of `asks`: `from`, the day it starts at, `days`, what's listed, each { at, many, asks }, and `next` how many more a press adds
// of the `left` ones. The day it starts at is there with nothing in it too and says so, or the date over the list would name another day than the first. `first` is the oldest day with any, or null. `known` is when the days that are read
// start. One that's still open is in the log however old it is, without what you asked around it, so it waits till its day is read.
export function timelineOf(asks, way, look, now = Date.now(), known = -Infinity) {
  const from = way.start(now, look),
    today = midnight(now),
    under = Map.groupBy(
      asks.filter(({ asked }) => asked >= known).sort((a, b) => b.asked - a.asked),
      ({ asked }) => Math.min(midnight(asked), today), // A clock that was set back.
    ),
    all = [...under.keys()],
    older = all.filter((at) => at <= from),
    many = older.reduce((sum, at) => sum + under.get(at).length, 0),
    upTo = (n, of) => (of - n <= 1 ? of : n),
    most = upTo(FIRST + way.more, many),
    days = !under.has(from) ? [{ at: from, many: 0, asks: [] }] : [];
  let room = most;
  for (const at of older) {
    if (room <= 0) break;
    days.push({ at, many: under.get(at).length, asks: under.get(at).slice(0, room) });
    room -= days.at(-1).asks.length;
  }
  const left = many - most;
  return { from, days, left, next: upTo(Math.min(STEP, left), left), first: all.at(-1) ?? null };
}

const nameOf = (at, now) => {
  const days = daysAgo(at, now);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : longDay(at);
};

export const dayHead = (t, { at, many }, tall, now = Date.now(), id = `asked-on-${daysAgo(at, now)}`) =>
  h_flex()
    .id(id)
    .h(tall)
    .flex_none()
    .gap(distance.next)
    .items_center()
    .child(div().map(textStyle.group).text_color(t.foreground).child(nameOf(at, now)))
    .child(
      div()
        .text_color(t.dim)
        .child(many ? figures(many, TEXT) : daysAgo(at, now) > 0 ? "Nothing asked" : "Nothing asked yet"),
    );

// Which day's name stays at the top of the window, and how far down from it, as { day, y }, or null while none does. The next day's heading
// pushes it up. `lines` is where each day starts (`past` in home-rings.js), `tall` the name's height and `over` the room over a day's own.
export const dayAtTop = (days, lines, { tall, over }) => {
  const { starts = new Map(), end = 0 } = lines ?? {},
    startOf = (day) => starts.get(`asked-day-${day.at}`),
    i = days.findLastIndex((day) => startOf(day) + over < 0),
    next = days[i + 1] ? startOf(days[i + 1]) : end;
  return i < 0 || next <= 0 ? null : { day: days[i], y: Math.min(0, next - tall) };
};

// The day whose requests are at the top of the window, once its own heading has gone past it, or a list of hours says nothing of which day they
// are. It goes along as the board's names do (board-view.js, `names`): one row in a list of its own, which Herdr asks for on each frame.
// `side` is how far a row's highlight reaches out. `moved` is told when the page has scrolled, which its scroll bar says nothing of.
export const dayInSight = (t, days, { tall, over, side, lines, moved }, now = Date.now()) => {
  let was = null; // Where what this lies over started at the last frame.
  const at = () => {
    const its = lines(),
      stays = dayAtTop(days, its, { tall, over }),
      first = its?.starts.values().toArray().at(-1); // Where what this lies over starts.
    if (first !== was) {
      was = first;
      moved?.();
    }
    return stays && { day: stays.day, top: stays.y - first };
  };
  return (
    div()
      .id("asked-over-days")
      .absolute()
      .top(0)
      .bottom(0)
      .left(-side)
      .right(-side)
      // A press on it isn't one on the row it hides. Nothing in a list like this can say so itself.
      .on_mouse_down("left", (e, cx) => {
        const down = e.local_position.y / (settings().zoom ?? 1),
          { top } = at() ?? {};
        if (down >= top && down < top + tall) cx.stop_propagation();
      })
      .child(
        v_virtual_list(
          "asked-day-in-sight",
          1,
          1,
          () => "day",
          () => {
            const its = at(),
              row = div().relative().h(1);
            if (!its) return [row];
            return [
              row.child(
                div()
                  .absolute()
                  .top(its.top)
                  .left(0)
                  .right(0)
                  .px(side)
                  .bg(t.background)
                  .child(dayHead(t, its.day, tall, now, "asked-in-sight")),
              ),
            ];
          },
        ).size_full(),
      )
  );
};
