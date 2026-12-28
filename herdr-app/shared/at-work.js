// Whose session is at work at this moment, for what says "being worked on": the picks in the Inbox and on Home, and your requests. No Herdr
// imports, so Node can test it.

import { isHq } from "./decision.js";

const MINUTE = 60_000;
export const RESTS_MS = 3 * MINUTE;
// HQ works on many things at once, so that it's busy says nothing of one it has had for longer than this.
const HQ_MS = 60 * MINUTE;
export const isHqsNow = (at, now = Date.now()) => now - at < HQ_MS;

// Those at work, by their name in lowercase, each with 0, or with when it came to rest. One between two of its turns still counts for a few
// minutes, so nothing hops from one line to the other and back. `now` are the names at work this moment. The same object while nothing changed.
export function steadyAtWork(before, names, now, rests = RESTS_MS) {
  const its = {};
  for (const name of names) its[name] = 0;
  for (const [name, since] of Object.entries(before)) {
    if (name in its) continue;
    if (now - (since || now) < rests) its[name] = since || now;
  }
  const keys = Object.keys(its);
  return keys.length === Object.keys(before).length && keys.every((name) => before[name] === its[name]) ? before : its;
}
// Whether what `by` has, since `at`, is being worked on. `names` has those that are at work.
export const isWorkedOn = (names, { by, at }, now = Date.now()) =>
  names.has((by || "hq").toLowerCase()) && (!isHq(by || "hq") || isHqsNow(at, now));
