// What Today on Home is drawn from: what went live and what you decided in each hour of the day, a few numbers of it, and what's usual for both.
// Usual is the days before today that the log Home reads has, six at most. A number of the day is set against what each of them had by this time of
// day, so a morning isn't called slow for being a morning. No Herdr imports, so Node can test it.

import { lengthOf, middle } from "./shared/ship-times.js";
import { shippedIn } from "./shared/shipped.js";
import { decidedOn, docsOn } from "./shared/today.js";

const HOURS = 24,
  MINUTE = 60_000,
  BEFORE = 6,
  // With fewer days than these there's no usual yet, and nothing says there is.
  DAYS_LEAST = 3;

// Midnight of the day `now` is in and of those before it, the newest first. By the calendar, since a day the clocks change on isn't 24 hours.
const midnights = (now) =>
  Array.from({ length: BEFORE + 1 }, (_, ago) => {
    const from = new Date(now);
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - ago);
    return from.getTime();
  });
const byDay = (list, starts, end) => {
  const days = starts.map(() => []);
  for (const one of list) {
    const ago = one.at < end ? starts.findIndex((start) => one.at >= start) : -1;
    if (ago >= 0) days[ago].push(one);
  }
  return days;
};
const middleOf = (list) => (list.length ? middle([...list].sort((a, b) => a - b)) : null);
const inHours = (list) => {
  const hours = Array.from({ length: HOURS }, () => []);
  for (const one of list) hours[new Date(one.at).getHours()].push(one);
  return hours;
};
// How long each took from being asked for to being live, in whole minutes, for those where that's known.
const tooks = (live) =>
  live.filter(({ entry }) => entry.took).map(({ entry }) => Math.max(1, Math.round(lengthOf(entry.took) / MINUTE)));

// What went live on a day before, each thing once as `shippedIn` has it, but without the words nobody reads: working those out for a week takes a
// third of what a draw has.
function onceEach(entries) {
  const seen = new Set();
  return entries.flatMap((entry) => {
    const key = `${entry.repo}\n${entry.change || entry.title}`;
    if (entry.kind !== "shipped" || seen.has(key)) return [];
    seen.add(key);
    return [{ entry, at: entry.at }];
  });
}

// All a reading of the log says about these days: what each hour of today had, and what one hour of a usual day has. Counting goes through
// thousands of entries, so it's once for each reading and day. `all` are the log's own entries where these are only one project's: a day it had nothing
// in is still a day you were here.
function read({ entries, decisions = [], all = entries }, now) {
  const starts = midnights(now),
    end = new Date(now).setHours(24, 0, 0, 0),
    its = byDay(entries, starts, end),
    decided = byDay(decisions, starts, end),
    wereHere = all === entries ? its : byDay(all, starts, end);
  const days = starts.map((from, ago) => ({
    from,
    any: wereHere[ago].length > 0,
    live: ago ? onceEach(its[ago]) : shippedIn(its[ago]).map((one) => ({ ...one, at: one.entry.at })),
    decided: decidedOn(decided[ago], from),
    docs: docsOn(its[ago], from),
  }));
  const [today, ...earlier] = days,
    before = earlier.filter(({ any }) => any), // A day with nothing in it at all says nothing of what's usual.
    isKnown = before.length >= DAYS_LEAST;
  const hours = (kind) => {
    const all = before.map((day) => inHours(day[kind]));
    return inHours(today[kind]).map((had, hour) => ({
      had,
      usual: isKnown ? Math.round(middleOf(all.map((day) => day[hour].length))) : 0,
    }));
  };
  return {
    today,
    before,
    isKnown,
    partial: isKnown && before.length < BEFORE,
    live: hours("live"),
    decided: hours("decided"),
    took: middleOf(tooks(today.live)),
    usually: isKnown ? middleOf(before.flatMap(({ live }) => tooks(live))) : null,
  };
}
const kept = new WeakMap();
export function dayIn(log, now = Date.now()) {
  const { entries, decisions } = log,
    day = new Date(now).setHours(0, 0, 0, 0),
    was = kept.get(entries);
  if (was?.day === day && was.decisions === decisions) return was.it;
  const it = read(log, now);
  kept.set(entries, { day, decisions, it });
  return it;
}

// The numbers of the day, each { id, n, usual }, with `usual` null where nothing is known of that, and none that is 0. `took` is in minutes. What's nearly
// always there comes first, so the rest of a morning's stand to the right of it as they come.
export function numbersOf({ today, before, isKnown, took, usually }, now = Date.now()) {
  // By the clock, since on a day it changes 10am is another number of hours from midnight.
  const time = new Date(now),
    till = ({ from }) =>
      new Date(from).setHours(time.getHours(), time.getMinutes(), time.getSeconds(), time.getMilliseconds()),
    byNow = (kind) =>
      isKnown
        ? Math.round(
            middleOf(
              before.map((day) => {
                const end = till(day);
                return day[kind].filter(({ at }) => at <= end).length;
              }),
            ),
          )
        : null;
  return [
    { id: "live", n: today.live.length, usual: byNow("live") },
    { id: "took", n: took === null ? 0 : Math.round(took), usual: usually === null ? null : Math.round(usually) },
    { id: "decided", n: today.decided.length, usual: byNow("decided") },
    { id: "read", n: today.docs.length, usual: byNow("docs") },
  ].filter(({ n }) => n);
}

// Where the hours go in `room`: { x, w, wide }, `x` where each starts and `w` how wide it is. Whole pixels, as wide as fit, and what's left over parts
// the four quarters of the day, so it ends where the room does.
export const HOUR_GAP = 3; // Room for the line at now, with a pixel to each side.
const QUARTER = HOURS / 4;
export function hoursIn(room) {
  const w = Math.max(1, Math.floor((room + HOUR_GAP) / HOURS) - HOUR_GAP),
    least = HOURS * (w + HOUR_GAP) - HOUR_GAP,
    spare = Math.max(0, room - least);
  return {
    w,
    x: Array.from(
      { length: HOURS },
      (_, hour) => hour * (w + HOUR_GAP) + Math.round((Math.floor(hour / QUARTER) * spare) / 3),
    ),
    wide: Math.max(room, least),
  };
}
// How tall one thing is with `most` in the fullest hour, as { step, size }: a brick of `size` px every `step`, the largest that fit in `room`. An hour is
// always as tall as what's in it, so on a very full day they're one bar with no parts, and never cut off.
const STEPS = [8, 6, 5, 4, 3];
export function bricksIn(most, room) {
  const step = STEPS.find((one) => one * most <= room);
  return step ? { step, size: step - 1 } : { step: room / most, size: null };
}
// The most in any hour of the day, or of a usual one, which it's drawn by from the morning on, so its bricks keep their size as the day fills.
export const mostOf = ({ live, decided }) =>
  Math.max(1, ...[...live, ...decided].flatMap(({ had, usual }) => [had.length, usual]));
// The bricks of `n` things in the hour at `x`, from the line at `line` `up` or down from it, with a pixel between.
export function stackIn(n, { x, w, line, up, step, size }) {
  if (!n) return [];
  if (size === null) {
    const h = Math.max(1, Math.round(n * step) - 1);
    return [{ x, y: up ? line - 1 - h : line + 2, w, h }];
  }
  return Array.from({ length: n }, (_, i) => ({ x, y: up ? line - (i + 1) * step : line + 2 + i * step, w, h: size }));
}
// The bricks of one hour as one shape, for what's only usual: an outline around each makes sixty small boxes for hours that haven't happened.
export function barOf(bricks) {
  if (!bricks.length) return [];
  const y = Math.min(...bricks.map((one) => one.y)),
    [{ x, w }] = bricks;
  return [{ x, y, w, h: Math.max(...bricks.map((one) => one.y + one.h)) - y }];
}
// Which hour a pointer at `at` px is on, the nearest one where it's between two.
export const hourAt = ({ x, w }, at) => {
  const next = x.findIndex((from) => at < from);
  if (next < 0) return HOURS - 1;
  return next && at < (x[next - 1] + w + x[next]) / 2 ? next - 1 : next;
};
