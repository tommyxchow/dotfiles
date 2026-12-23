// What the usage chart says: the plan's windows, or this week's dollars against a budget where a plan has none.
// No Herdr imports, so Node can test it.

import { duration, thousands } from "./shared/format.js";

const HOUR = 3_600_000, WINDOWS = [{ id: "5h", name: "5 hours", whole: "the 5 hours", long: 5 * HOUR }, { id: "7d", name: "7 days", whole: "the week", long: 7 * 24 * HOUR }];
// Two sessions can have read one window's reset a moment apart.
const SAME_MS = 90_000;

// A session's windows, as { id, used, resets }. The statusline writes `limits`, like "5h:82:1766273400 7d:40:", and
// `usage`, in words, which a session started before that label has alone.
export function readWindows({ limits, usage } = {}) {
  if (limits) return limits.split(" ").map((part) => /^(5h|7d):(\d+):(\d*)$/.exec(part)).filter(Boolean).map(([, id, used, resets]) => ({ id, used: Number(used), resets: resets ? Number(resets) * 1000 : null }));
  return [...String(usage ?? "").matchAll(/(5h|7d) (?:(\d+)%|(out))/g)].map(([, id, used, out]) => ({ id, used: out ? 100 : Number(used), resets: null }));
}

// The windows as they are now, out of every session's. Each reports the whole account as of its own last answer, so
// the latest window counts, at the most any of them saw of it. One that has reset says nothing of now,
// and neither does one with no time once another has one.
export function windowsNow(sessions, now) {
  return WINDOWS.flatMap(({ id, name }) => {
    const all = sessions.flat().filter((one) => one.id === id), known = all.some((one) => one.resets !== null), dated = all.filter((one) => one.resets > now);
    const newest = Math.max(...dated.map((one) => one.resets)), same = known ? dated.filter((one) => newest - one.resets <= SAME_MS) : all;
    return same.length ? [{ id, name, used: Math.max(...same.map((one) => one.used)), resets: known ? newest : null }] : [];
  });
}

// The time a window covers, as { from, to, whole }, with what a sentence calls all of it, or null where nothing says when it resets.
export function timeOf({ id, resets }) {
  const { long, whole } = WINDOWS.find((one) => one.id === id);
  return resets ? { from: resets - long, to: resets, whole } : null;
}

// How `used` percent of something is going against an even pace over { from, to }, or null where it can't be told or is used up:
// { gone, ends, out }. `gone` is the share of the time that has passed, in percent, which is also where an even pace would be.
// `ends` is what it comes to if it goes on like this, and `out` when it runs out where that's clearly before the end.
// One that just began has no `ends`: an hour's work of a week would make any guess of it wild.
const TELLS = 0.1;
// From here to there the end is close enough to all of it that saying which side it's on would be a guess.
const EVEN = [97, 103];
export function paceOf({ used, from, to }, now) {
  const gone = (now - from) / (to - from);
  if (!(gone >= 0 && gone <= 1) || used >= 100) return null;
  if (gone < TELLS) return { gone: gone * 100, ends: null, out: null };
  const ends = used / gone;
  return { gone: gone * 100, ends, out: ends > EVEN[1] ? from + ((now - from) * 100) / used : null };
}
// "under", "even", "over", or null while it's too early to tell.
export const sideOf = ({ ends }) => (ends === null ? null : ends < EVEN[0] ? "under" : ends > EVEN[1] ? "over" : "even");

// The line under a window's bar. `soon` writes the moment it runs out.
export function windowLine({ used }, pace, { whole }, soon) {
  const passed = `${Math.floor(pace.gone)}% of ${whole} gone`, side = sideOf(pace);
  if (!used) return `${passed}, nothing used yet`;
  return side === null ? passed : `${passed}, ${side === "over" ? `on pace to run out ${soon(pace.out)}` : side === "even" ? "about even" : `on pace to end at ${Math.round(pace.ends)}%`}`;
}
// What the mark on a bar says, and how this one stands to it. A tenth off is still "a little".
export function markWords(passed, uses, pace) {
  const side = sideOf(pace), little = pace.ends > 90 && pace.ends < 110;
  return `The line marks now: ${passed}. ${side === null ? "It's too early to say where this ends." : `${uses}, so ${{ under: `you have ${little ? "a little" : "room"} to spare`, even: "you're about even", over: `you're going ${little ? "a little " : ""}too fast to last` }[side]}.`}`;
}

// "2h 46m", "3d 3h" or "12m", to the nearest minute and never none.
export const until = (at, now) => duration(Math.max(1, Math.round((at - now) / 60_000)) * 60_000);

// ---- the week, from Monday

export function mondayOf(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
// Which day of it, from 0 for Monday.
export const dayIndex = (at) => (new Date(at).getDay() + 6) % 7;

// A budget as someone types it, "250" or "$1,250.50", in dollars. 0 takes it away, and null is no number at all.
export function budgetIn(words) {
  const plain = String(words).trim().replace(/^\$/, "").replaceAll(",", "");
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}
// "$1,460"
export const dollars = (n) => `$${thousands(Math.round(n))}`;
