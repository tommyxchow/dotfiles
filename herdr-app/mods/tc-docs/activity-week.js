// What Activity's week says, worked out from the log and drawn by activity-calendar.js. No Herdr imports of its own, so Node can test it.

import { dayOf } from "./shared/activity.js";
import { count, longDay } from "./shared/format.js";
import { hoursIn, inDay, linesOf, spansOf } from "./shared/spans.js";
import { liveAt, pickedOf, shippedAs } from "./shared/stories.js";

export const DAYS = 7;
// By the calendar and not in milliseconds, since a day the clocks change on isn't 24 hours.
export const later = (at, days) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};
export const midnight = (at) => later(at, 0);
const name = (by) => by?.toLowerCase() ?? "";

// ---- the week

// Everything that happened, for the dots on a session's bar and the lines of its card: { id, at, kind, by, says, story }. One message can
// answer several sessions, so a decision's id has whose it is and what it was too.
const marksOf = (entries, stories, storyIn) => [
  ...entries
    .filter(({ kind }) => kind === "shipped" || kind === "wrong")
    .map((entry) => ({
      id: entry.id,
      at: entry.kind === "shipped" ? liveAt(entry) : entry.at, // As its story has it.
      kind: entry.kind,
      by: entry.by,
      says: entry.kind === "shipped" ? shippedAs(entry) : entry.title,
      story: storyIn.get(entry.id) ?? null,
    })),
  ...stories.flatMap((story) =>
    story.decisions.map((one) => ({
      id: [one.entries[0].id, one.by, one.title].join("/"),
      at: one.at,
      kind: "decided",
      by: one.by ?? one.entries[0].by,
      says: pickedOf(one).won || one.title,
      back: Boolean(one.back),
      story,
    })),
  ),
];

// The seven days up to the one that starts at `end`, the newest first, each { start, day, bars, loose, busy, ran, decided }. A bar has the `story` of
// its session that day, or null, `loose` is what no session's bar has, like what HQ did, with its own, and `decided` how many of `decisions`
// were made, without those sent back. `since` is from when the log was read.
export function weekOf({ closes, entries, stories, decisions = [], running, since, end, now }) {
  const from = later(end, 1 - DAYS),
    to = later(end, 1),
    storyIn = new Map(stories.flatMap((story) => (story.entries ?? []).map(({ id }) => [id, story]))),
    near = ({ at }) => at >= later(from, -1) && at < later(to, 1), // A session can start the day before, and a push can come the day after.
    { spans, loose } = spansOf({
      closes, // All of them, since how long one rested is counted from its last word, however long ago.
      marks: marksOf(entries.filter(near), stories.filter(near), storyIn),
      running: to > now ? running : [],
      since: since ?? 0,
      now,
    });
  const told = Map.groupBy(stories, (story) => `${story.day}/${name(story.by)}`),
    // A session's story of that day, the one this work is in where it has two, or the story of the other day it ran on: it's told on the day it ended.
    storyOf = (bar, day, start, next) => {
      const has = (story) => bar.marks.some((mark) => mark.story === story);
      for (const at of [start, bar.to, bar.from]) {
        const on = at >= start && at < next ? day : dayOf(at),
          some = told.get(`${on}/${name(bar.by)}`);
        if (some) return some.find(has) ?? some[0];
      }
      return null;
    },
    decided = Map.groupBy(
      decisions.filter((one) => !one.decisions?.[0].back),
      ({ at }) => dayOf(at),
    );
  const days = Array.from({ length: DAYS }, (_, i) => {
    const start = later(end, -i),
      day = dayOf(start),
      next = later(start, 1),
      bars = inDay(spans, start).map((bar) => ({ ...bar, story: storyOf(bar, day, start, next) }));
    return {
      start,
      day,
      bars,
      loose: loose.filter(({ at }) => at >= start && at < next),
      ...busyOf(bars, start),
      decided: decided.get(day)?.length ?? 0,
    };
  });
  return { days };
}

const HOURS = 24,
  LEAST_LONG = 0.1; // Of an hour, for a session the log has only one word of.
// Of each hour of a day: how many sessions were at work, on average over the hour, and how many `ran` at some time in it, however short.
function busyOf(bars, start) {
  const busy = Array(HOURS).fill(0),
    ran = Array(HOURS).fill(0),
    hourOf = hoursIn(start);
  for (const { since, until } of bars) {
    const from = Math.min(hourOf(since), HOURS - LEAST_LONG),
      to = Math.max(hourOf(until), from + LEAST_LONG);
    for (let hour = Math.floor(from); hour < to; hour++) {
      busy[hour] += Math.min(to, hour + 1) - Math.max(from, hour);
      ran[hour]++;
    }
  }
  return { busy, ran };
}
// How many hours of the day that starts at `start` have begun at `now`.
export function begunIn(start, now) {
  if (now < start) return 0;
  if (now >= later(start, 1)) return HOURS;
  let hour = 0;
  while (hour < HOURS && new Date(start).setHours(hour) <= now) hour++;
  return hour;
}
// From how many at once an hour is a step stronger. The same on every day, so that days compare.
const STEPS = [0, 2, 4, 7];
// A day's hours as a strip, those as busy as the one before in one piece: { from, to, level }. An hour still ahead at `now` has no level.
export function stripOf({ start, busy }, now) {
  const pieces = [],
    begun = begunIn(start, now);
  for (const [hour, many] of busy.entries()) {
    const level = hour >= begun ? null : STEPS.filter((least) => many > least).length,
      last = pieces.at(-1);
    if (last?.level === level) last.to = hour + 1;
    else pieces.push({ from: hour, to: hour + 1, level });
  }
  return pieces;
}
// What a day came to, in a few quiet words.
export const countsOf = ({ shipped, wrong, decided = undefined, made = 0, docs = 0 }) =>
  [
    shipped && `${shipped} shipped`,
    wrong && `${wrong} went wrong`,
    decided && `you decided ${decided}`,
    made && `${made} decided for you`,
    docs && count(docs, "new doc"),
  ]
    .filter(Boolean)
    .join(", ");

export const BAR = 20,
  PITCH = 23,
  DOT = 5,
  LANE = 14; // Under a day's bars, for what's `loose`.
const LEAST = 5, // As wide as the shortest one is drawn.
  NAME_AT = 6, // How far into its bar a name starts.
  OVER = 8, // Of a day's own, over and under its bars.
  FEWEST = 2; // Lines a day has room for, or its name wouldn't fit.

// A day still going ends at `now`, so no name runs on into hours that haven't been.
// Where all of a day goes in `wide` px: { tall, bars, dots }. `px` says how wide a name is, and `most` is how many lines a day has before names are cut.
export function dayIn({ start, bars, loose }, { wide, px, most = 9, now = 0 }) {
  const hourOf = hoursIn(start),
    x = (at) => Math.round((hourOf(at) / HOURS) * wide),
    going = now >= start && now < later(start, 1);
  const { placed, lines } = linesOf(
    bars
      .map((bar) => {
        const left = Math.min(x(bar.since), wide - LEAST);
        return { ...bar, left, right: Math.max(x(bar.until), left + LEAST), name: px(bar.by) + 2 * NAME_AT };
      })
      .sort((a, b) => a.left - b.left),
    { most, edge: going ? x(now) - 2 : wide },
  );
  const under = OVER + Math.max(FEWEST, lines) * PITCH;
  return {
    tall: under + (loose.length ? LANE : 0) + OVER - (PITCH - BAR),
    bars: placed.map(({ line, nameAt, room, ...bar }) => ({
      ...bar,
      top: OVER + line * PITCH,
      named: {
        left: nameAt + NAME_AT,
        room: Math.floor(Math.min(room, Math.max(bar.name, bar.right - nameAt)) - NAME_AT),
      },
      dots: bar.marks.map((mark) => ({
        ...mark,
        left: Math.max(bar.left, Math.min(x(mark.at) - DOT / 2, bar.right - DOT)),
      })),
    })),
    // Those at the same spot are one dot, `also` with the others, and what went wrong is on top.
    dots: [...Map.groupBy(loose, ({ at }) => Math.max(0, Math.min(x(at) - DOT / 2, wide - DOT)))].map(
      ([left, marks]) => {
        const [first, ...also] = marks.toSorted(
          (a, b) =>
            Number(b.kind === "wrong") - Number(a.kind === "wrong") ||
            Number(Boolean(a.back)) - Number(Boolean(b.back)),
        );
        return { ...first, also, left, top: under + (LANE - DOT) / 2 };
      },
    ),
    x,
  };
}

// What's under the pointer at x, y: the bar, or the closest dot of what's loose, or null. A bar is taken from its whole line and its name counts as part of it.
const NEAR = 6;
export function under({ bars, dots }, x, y) {
  const bar = bars.find(
    ({ left, right, top, named }) =>
      y >= top &&
      y < top + PITCH &&
      x >= Math.min(left, named.left) - 1 &&
      x <= Math.max(right, named.room > 0 ? named.left + named.room : 0) + 1,
  );
  if (bar) return bar;
  const off = (dot) => Math.abs(dot.left + DOT / 2 - x),
    near = dots.filter((dot) => off(dot) <= NEAR && y >= dot.top - NEAR && y <= dot.top + DOT + NEAR);
  return near.sort((a, b) => off(a) - off(b))[0] ?? null;
}

// "Dec 18–24", and with a month's name on both sides where they're two.
const short = (at) => {
  const [, date] = longDay(at).split(", "),
    [month, number] = date.split(" ");
  return [month.slice(0, 3), number];
};
// What a day that starts at `start` is called, where `today` is when today did.
export const nameOf = (start, today) =>
  start === today ? "Today" : start === later(today, -1) ? "Yesterday" : longDay(start).split(", ")[0];
export function weekWords(end) {
  const [month, from] = short(later(end, 1 - DAYS)),
    [last, to] = short(end);
  return month === last ? `${month} ${from}\u2013${to}` : `${month} ${from} \u2013 ${last} ${to}`;
}
