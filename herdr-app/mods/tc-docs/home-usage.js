// What the usage chart says: the plan's windows, or this week's dollars against a budget where a plan has none.
// No Herdr imports, so Node can test it.

import { duration, thousands } from "./shared/format.js";

const WINDOWS = [{ id: "5h", name: "5 hours" }, { id: "7d", name: "7 days" }];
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
