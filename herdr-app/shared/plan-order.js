// What's next, for the list under the chart on Today (tc-docs/day-chart.js): what runs now, then what starts after it, in order, each with a general size. It
// goes through HQ's order (schedule.js) as `schedule.mjs run` does, with how long such work took before. It reads nothing and calls nothing of Herdr's.
//
// It names no hour. Tommy wants "a general estimate" and "to know whats happening next", and the hours it named until 2027 were right for 34 of 95 jobs. A size is
// said only while it holds for 8 such jobs in 10: of the 113 finished by then "under 2 hours" and "under 3 hours" did for 85 in 100, and "an hour or two"
// for 6 in 10. Each page works that out again from its own last jobs (`sizesIn`).

import { AT_ONCE, firstOf, inTurn, isNight, kindOf } from "./schedule.js";

const MINUTE = 60_000,
  HOUR = 60 * MINUTE,
  KEPT = 20, // How many of its last a guess goes by, so it follows a new model or a new way of working.
  LEAST = 5, // Fewer than this of one kind, and it goes by all of them.
  KNOWN = 8, // Fewer than this at all, and nothing is said.
  TRIED = 5, // Shorter than this many minutes was a try, and no job.
  LATE = 30, // What's left of one that has run longer than all before it.
  SIZES = [60, 120, 180], // In minutes, and longer than the last is no size anybody can plan with.
  HOLDS = 0.8;

// The one in the middle.
function middle(some) {
  const sorted = some.toSorted((a, b) => a - b),
    i = (sorted.length - 1) / 2;
  return (sorted[Math.floor(i)] + sorted[Math.ceil(i)]) / 2;
}

// ---- how long work takes

// What HQ's finished jobs took, from the text of model-jobs.jsonl (bin/model-jobs.mjs), as { all, kinds: { "opus high": [minutes] }, sizes }, the newest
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
    sizes: sizesIn(jobs),
  };
}
// The size each kind of work usually stays under, in minutes, and `any` for a kind with too few of its own. One is there only if it held for 8 in 10 of the
// last such jobs, and if saying it before each of the last ones would have been right as often.
export function sizesIn(jobs) {
  const sizeOf = (before, kind) => {
      const same = before.filter((one) => one.kind === kind),
        some = (same.length >= KNOWN ? same : before).slice(-KEPT);
      return some.length < KNOWN
        ? undefined
        : SIZES.find((size) => some.filter(({ min }) => min <= size).length >= HOLDS * some.length);
    },
    tries = new Map();
  for (let i = Math.max(0, jobs.length - 3 * KEPT); i < jobs.length; i++) {
    const size = sizeOf(jobs.slice(0, i), jobs[i].kind);
    if (size) tries.set(size, [...(tries.get(size) ?? []), jobs[i].min <= size]);
  }
  const isGood = (size) => {
    const its = tries.get(size) ?? [];
    return its.length >= KNOWN && its.filter(Boolean).length >= HOLDS * its.length;
  };
  return Object.fromEntries(
    [...new Set(jobs.map(({ kind }) => kind)), "any"]
      .filter((kind) => kind === "any" || jobs.filter((one) => one.kind === kind).length >= KNOWN)
      .map((kind) => [kind, sizeOf(jobs, kind)])
      .filter(([, size]) => isGood(size)),
  );
}
// How many minutes one that has run for `spent` likely has left.
export function leftOf(took, kind, spent = 0) {
  const some = (took.kinds[kind] ?? took.all).filter((min) => min > spent);
  return some.length < 3 ? LATE : middle(some) - spent;
}

// ---- the order

// Whether a worker that runs `since` then is the one its `line` started: that says so, or the page it's from was `written` before.
export const isBegun = (line, since, written) =>
  Boolean(line && (line.started || (since && written && since > written)));

// What's planned, a row each in the order it comes: { id, says, turn, from, to, size, under, why, since, who }, with `who` the session at work. `turn` is "you" for what
// waits on you, "now", "next" for what starts as a place gets free, "then" for what waits for another job, and "tonight". `from` and `to` are its
// likely start and end, which only the order goes by, and are left out where nobody can say. `size` is how long such work usually takes at most, in minutes.
//
// `work` is the page's (`workOf` in schedule.js) with `at`, when that was written, and `running` who is at work: { id, says, since, isApart }, with `since` when
// it started or null, and `isApart` for a session that isn't HQ's, so it takes none of HQ's places. `there` has the names of all sessions that are up.
export function planned({ lines, took, at: written, away = false, held = false }, running, now, there = new Set()) {
  const own = new Map(lines.map((line) => [line.id, line])),
    isNamed = new Set(lines.map(({ id }) => id)),
    ends = new Map(), // When each line's work is over, by its id,
    sessions = new Map(), // and each session, by its name.
    begun = new Set(lines.filter(({ started }) => started).map(({ id }) => id));
  const endOf = (kind, since) =>
      took ? now + leftOf(took, kind, Math.max(0, now - (since ?? now)) / MINUTE) * MINUTE : undefined,
    // One that has run past it says none.
    sizeOf = (kind, since = null) => {
      const size = took?.sizes?.[kind] ?? (took?.kinds[kind]?.length >= KNOWN ? undefined : took?.sizes?.any);
      return size && (since === null || now - since < size * MINUTE) ? { size } : {};
    };
  const live = running.map(({ id, says, since, isApart = false }) => {
    // A line of its name that hasn't begun is a follow-up, for when this one is over.
    const line = isBegun(own.get(id), since, written) ? own.get(id) : null,
      began = line?.started ?? since ?? null,
      to = endOf(line?.kind, began);
    sessions.set(id, to ?? Infinity);
    if (line) {
      begun.add(id);
      ends.set(id, to);
    }
    return {
      id: isNamed.has(id) && !line ? `${id}:now` : id,
      who: id,
      says: line?.says ?? says,
      turn: "now",
      since: began,
      isApart,
      ...(to && { from: now, to }),
      ...sizeOf(line?.kind, began),
    };
  });
  // One that has begun and isn't at work this minute, like while its checks run, takes no place, and what comes after it still waits.
  for (const { id, kind, started } of lines) if (begun.has(id) && !ends.has(id)) ends.set(id, endOf(kind, started));
  // Any other that's up and not at work may go on, and nobody can say until when.
  for (const name of there) if (!sessions.has(name) && !begun.has(name)) sessions.set(name, Infinity);

  const queued = lines.filter(({ id }) => !begun.has(id)),
    left = new Set(queued),
    most = away ? AT_ONCE.away : AT_ONCE.here,
    busy = live.filter(({ isApart }) => !isApart).map(({ to }) => to),
    // HQ starts one by hand when it's told that a worker ended.
    byHand = busy.length ? Math.min(...busy) : now,
    starts = new Map();
  const isGone = (name, t) => (sessions.get(name) ?? now) <= t,
    isOver = (name, t) => isGone(name, t) && (!isNamed.has(name) || ends.get(name) <= t),
    isDue = ({ part }, t) => part === "today" || away || isNight(t),
    canStart = ({ id, part, waits }, t) =>
      isDue({ part }, t) && isGone(id, t) && (!waits || (waits.on === "job" && !waits.never && isOver(waits.job, t)));
  for (let t = now; took && !held && left.size;) {
    const some = [...left],
      // Until HQ gets to one of its own it can't start, but one that runs alone keeps its turn.
      { line: next } = firstOf(
        inTurn(
          ["today", "tonight"].flatMap((part) => some.filter((line) => line.part === part)),
          busy.filter((end) => end > t).length >= most,
        )
          .filter((line) => canStart(line, t))
          .map((line) => ({ ...line, hand: line.hand && t < byHand })),
        // One whose name a session still has holds its screens as well, as in `nextUp`.
        lines.filter((line) => ends.get(line.id) > t || (left.has(line) && isDue(line, t) && !isGone(line.id, t))),
      );
    if (next) {
      const to = t + leftOf(took, next.kind) * MINUTE;
      starts.set(next.id, { from: t, to });
      ends.set(next.id, to);
      busy.push(to);
      left.delete(own.get(next.id));
      continue;
    }
    // The next moment something can change: a job ends, or the evening begins.
    const later = [...ends.values(), ...sessions.values(), ...busy, eveningAfter(t)].filter((one) => one > t);
    if (!later.length || Math.min(...later) > now + 24 * HOUR) break;
    t = Math.min(...later);
  }
  const turnOf = ({ part, waits, under }) =>
      waits?.on === "you" ? "you" : part === "tonight" && !away && !isNight(now) ? "tonight" : under ? "then" : "next",
    rows = queued.map((line) => {
      const { id, says, under, why } = line;
      return {
        id,
        says,
        turn: turnOf(line),
        ...starts.get(id),
        ...(turnOf(line) !== "you" && sizeOf(line.kind)),
        ...(under && { under }),
        ...(why && { why }),
      };
    });
  return [
    ...rows.filter(({ turn }) => turn === "you"),
    ...live.toSorted((a, b) => (a.to ?? 0) - (b.to ?? 0)),
    // HQ's own order where none of them can start.
    ...["next", "then", "tonight"].flatMap((turn) =>
      rows
        .filter((row) => row.turn === turn)
        .toSorted((a, b) => (a.from ?? Number.MAX_VALUE) - (b.from ?? Number.MAX_VALUE)),
    ),
  ];
}
function eveningAfter(t) {
  if (isNight(t)) return Infinity;
  const day = new Date(t);
  while (!isNight(day.getTime())) day.setHours(day.getHours() + 1, 0, 0, 0);
  return day.getTime();
}

// ---- how it's said

export const underSays = (size) => `under ${size === 60 ? "an hour" : `${size / 60} hours`}`;
export const sizeSays = (size) => `usually ${underSays(size)}`;
// The word a row leads with. "later" is for what comes after the day (`planOn` in tc-docs/today-front.js).
export const TURNS = { you: "waits", now: "now", next: "next", then: "then", tonight: "tonight", later: "later" };
