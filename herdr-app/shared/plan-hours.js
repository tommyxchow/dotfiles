// About when what's planned will run, for the chart on Today (tc-docs/day-chart.js): when what runs now ends, and when each thing after it starts. It goes
// through HQ's order (schedule.js) as `schedule.mjs run` does, with how long such work took before. It reads nothing and calls nothing of Herdr's.
//
// How fine a time may be said comes from how far off such guesses were. Over the last 40 jobs of December 2026 half were off by more than 36 minutes and a
// quarter by more than 48, so that's the hour and never the minute. Each page works it out again from its own last jobs (`missOf`).

import { STARTS } from "./today-front.js";
import { clock } from "./format.js";
import { AT_ONCE, isNight, kindOf } from "./schedule.js";

const MINUTE = 60_000,
  HOUR = 60 * MINUTE,
  KEPT = 20, // How many of its last a guess goes by, so it follows a new model or a new way of working.
  LEAST = 5, // Fewer than this of one kind, and it goes by all of them.
  KNOWN = 8, // Fewer than this at all, and no time is said.
  TRIED = 5, // Shorter than this many minutes was a try, and no job.
  LATE = 30, // What's left of one that has run longer than all before it.
  FINE = 20, // Guesses this near may say the half hour,
  ROUGH = 75, // and ones further off than this only the part of the day.
  NEAR = 3 * HOUR; // Past this, new work has come in between, so only the part of the day is said.

const at = (sorted, part) => {
  const i = (sorted.length - 1) * part,
    low = Math.floor(i);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (i - low);
};
const inOrder = (some) => some.toSorted((a, b) => a - b);

// ---- how long work takes

// What HQ's finished jobs took, from the text of model-jobs.jsonl (bin/model-jobs.mjs), as { all, kinds: { "opus high": [minutes] }, miss }, the newest
// last, or null while there are too few to go by.
export function tookIn(text) {
  const jobs = text.split("\n").flatMap((line) => {
    try {
      const { min, built, effort } = JSON.parse(line);
      return min > TRIED ? [{ min, kind: kindOf(built, effort) }] : [];
    } catch {
      return []; // An empty line, or one half written.
    }
  });
  if (jobs.length < KNOWN) return null;
  const kinds = {};
  for (const { kind, min } of jobs) (kinds[kind] ??= []).push(min);
  return {
    all: jobs.slice(-KEPT).map(({ min }) => min),
    kinds: Object.fromEntries(
      Object.entries(kinds)
        .filter(([, some]) => some.length >= LEAST)
        .map(([kind, some]) => [kind, some.slice(-KEPT)]),
    ),
    miss: missOf(jobs),
  };
}
// How far off a guess usually was, in minutes: each of the last jobs as it would have been guessed from those before it.
export function missOf(jobs) {
  const off = jobs.flatMap(({ kind, min }, i) => {
    const before = jobs.slice(0, i),
      same = before.filter((one) => one.kind === kind),
      some = (same.length >= LEAST ? same : before).slice(-KEPT);
    return some.length >= LEAST ? [Math.abs(min - at(inOrder(some.map((one) => one.min)), 0.5))] : [];
  });
  return off.length ? Math.round(at(inOrder(off.slice(-2 * KEPT)), 0.5)) : ROUGH + 1;
}
// What's left of a job that has run for `spent` minutes: { low, mid, high }, where half of those like it ended between low and high.
export function leftOf(took, kind, spent = 0) {
  const some = inOrder((took.kinds[kind] ?? took.all).filter((min) => min > spent));
  if (some.length < 3) return { low: LATE / 2, mid: LATE, high: 2 * LATE };
  return { low: at(some, 0.25) - spent, mid: at(some, 0.5) - spent, high: at(some, 0.75) - spent };
}

// ---- the order, by the clock

// What's planned, a row each in the order it comes: { id, says, kind, from, to, low, high, under, why, yours, since }. `kind` is "now" for what runs, "next"
// for what starts later and "none" for what has no time. `from` and `to` are its likely start and end, and it likely ends between `low` and `high`.
//
// `work` is the page's (`workOf` in schedule.js), and `running` who is at work: { id, says, since }, with `since` when it started or null.
export function planned({ lines, took, away = false, held = false }, running, now) {
  const own = new Map(lines.map((line) => [line.id, line])),
    ends = new Map(), // When each job is over, by its name.
    isLive = new Set(running.map(({ id }) => id));
  const goesOn = (id, since) => {
    if (!took) return {};
    const left = leftOf(took, own.get(id)?.kind, Math.max(0, now - (since ?? now)) / MINUTE);
    ends.set(id, now + left.mid * MINUTE);
    return { from: now, to: ends.get(id), low: now + left.low * MINUTE, high: now + left.high * MINUTE };
  };
  const live = running.map(({ id, says, since }) => {
    const began = own.get(id)?.started ?? since ?? null;
    return { id, says: own.get(id)?.says ?? says, kind: "now", since: began, ...goesOn(id, began) };
  });
  // One that has begun and isn't at work this minute, like while its checks run, takes no place, and what comes after it still waits.
  for (const { id, started } of lines) if (started && !isLive.has(id)) goesOn(id, started);

  const queued = lines.filter(({ id, started }) => !started && !isLive.has(id)),
    left = new Set(queued),
    most = away ? AT_ONCE.away : AT_ONCE.here,
    busy = live.map(({ to }) => to),
    starts = new Map();
  const isNamed = new Set(queued.map(({ id }) => id));
  const canStart = ({ part, waits }, t) =>
    (part === "today" || away || isNight(t)) &&
    (!waits ||
      (waits.on === "job" &&
        !waits.never &&
        (ends.has(waits.job) ? ends.get(waits.job) <= t : !isNamed.has(waits.job))));
  for (let t = now; took && !held && left.size;) {
    const some = [...left],
      next = ["today", "tonight"]
        .flatMap((part) => some.filter((line) => line.part === part))
        .find((line) => canStart(line, t));
    if (next && busy.filter((end) => end > t).length < most) {
      const takes = leftOf(took, next.kind),
        to = t + takes.mid * MINUTE;
      starts.set(next.id, { from: t, to, low: t + takes.low * MINUTE, high: t + takes.high * MINUTE });
      ends.set(next.id, to);
      busy.push(to);
      left.delete(next);
      continue;
    }
    // The next moment something can change: a job ends, or the evening begins.
    const later = [...ends.values(), ...busy, eveningAfter(t)].filter((one) => one > t);
    if (!later.length || Math.min(...later) > now + 24 * HOUR) break;
    t = Math.min(...later);
  }
  const rows = queued.map((line) => {
    const { id, says, under, why } = line,
      its = starts.get(id);
    return {
      id,
      says,
      kind: its ? "next" : "none",
      part: line.part,
      ...its,
      ...(under && { under }),
      ...(why && { why }),
      ...(line.waits?.on === "you" && { yours: true }),
    };
  });
  return [
    ...live.toSorted((a, b) => (a.to ?? 0) - (b.to ?? 0)),
    ...rows.filter(({ kind }) => kind === "next").toSorted((a, b) => a.from - b.from),
    ...rows
      .filter(({ kind }) => kind === "none")
      .toSorted((a, b) => Number(Boolean(b.yours)) - Number(Boolean(a.yours))),
  ];
}
function eveningAfter(t) {
  if (isNight(t)) return Infinity;
  const day = new Date(t);
  while (!isNight(day.getTime())) day.setHours(day.getHours() + 1, 0, 0, 0);
  return day.getTime();
}

// ---- how it's said

// "around 7pm", or "this evening" when that's too far off to name an hour. `miss` is how far off such guesses were.
export function aboutSays(t, now, miss) {
  if (t - now > NEAR || miss > ROUGH) return partSays(t, now);
  const step = miss <= FINE ? HOUR / 2 : HOUR,
    near = Math.round((t - new Date(now).setHours(0, 0, 0, 0)) / step) * step + new Date(now).setHours(0, 0, 0, 0);
  // An hour that's over already, or about to be, is no news of what's ahead.
  if (near - now < 10 * MINUTE) return "soon";
  const time = clock(near).replace(":00", "");
  return `around ${{ "12am": "midnight", "12pm": "noon" }[time] ?? time}`;
}
function partSays(t, now) {
  const hour = new Date(t).getHours(),
    isToday = new Date(t).getDate() === new Date(now).getDate();
  if (hour < STARTS) return isToday ? "tonight" : "after midnight";
  const part = hour < 12 ? "morning" : hour < 17 ? "afternoon" : hour < 21 ? "evening" : "";
  if (!part) return "tonight";
  return isToday ? `this ${part}` : "tomorrow";
}
// The few words a row leads with.
export function whenOf({ kind, from, to, part }, now, miss) {
  if (kind === "now") return to ? endSays(aboutSays(to, now, miss)) : "now";
  if (kind === "next") return aboutSays(from, now, miss);
  return part === "tonight" ? "tonight" : "today";
}
const endSays = (about) => (about === "soon" ? "now, done soon" : `now to ${about}`);
