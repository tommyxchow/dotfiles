// How much of the Claude plan is used, for the ring at the sidebar's foot and its card: the plan's windows, or the week's or the month's dollars against a budget where a plan has none.
// No Herdr imports, so Node can test it.

import { clock, daysAgo, duration, longDay, thousands } from "./format.js";

const HOUR = 3_600_000,
  WINDOWS = [
    { id: "5h", name: "5 hours", whole: "the 5 hours", long: 5 * HOUR },
    { id: "7d", name: "7 days", whole: "the week", long: 7 * 24 * HOUR },
  ];
// From where a limit is nearly used up, which is where hq asks before it starts more.
export const NEARLY = 75;
// Two sessions can have read one window's reset a moment apart.
export const SAME_MS = 90_000;

// A session's windows, as { id, used, resets }. The statusline writes `limits`, like "5h:82:1766273400 7d:40:", and
// `usage`, in words, which a session started before that label has alone.
export function readWindows({ limits = "", usage = "" } = {}) {
  if (limits)
    return limits
      .split(" ")
      .map((part) => /^(5h|7d):(\d+):(\d*)$/.exec(part))
      .filter(Boolean)
      .map(([, id, used, resets]) => ({ id, used: Number(used), resets: resets ? Number(resets) * 1000 : null }));
  return [...String(usage ?? "").matchAll(/(5h|7d) (?:(\d+)%|(out))/g)].map(([, id, used, out]) => ({
    id,
    used: out ? 100 : Number(used),
    resets: null,
  }));
}

// The windows as they are now, out of every session's. Each reports the whole account as of its own last answer, so
// the latest window counts, at the most any of them saw of it. One that has reset says nothing of now,
// and neither does one with no time once another has one.
export function windowsNow(sessions, now) {
  return WINDOWS.flatMap(({ id, name }) => {
    const all = sessions.flat().filter((one) => one.id === id),
      known = all.some((one) => one.resets !== null),
      dated = all.filter((one) => one.resets > now);
    const newest = Math.max(...dated.map((one) => one.resets)),
      same = known ? dated.filter((one) => newest - one.resets <= SAME_MS) : all;
    return same.length
      ? [{ id, name, used: Math.max(...same.map((one) => one.used)), resets: known ? newest : null }]
      : [];
  });
}

// The limits as the running sessions report them, or while none does as the last ones did (`kept`), until those reset. Never
// both: a plan can lose a window. A terminal keeps its labels once its session quit, so the older one, in words that
// give no time, counts only where a session runs and where none has the newer one. `keep` says it's worth keeping anew.
const local = (k) => !k.address.includes("/"); // Another computer can be on another account.
export function limitsIn(terminals, kept, now) {
  const all = terminals.filter((k) => k.state === "live" && local(k)),
    dated = all.filter((k) => k.labels?.limits),
    live = (dated.length ? dated : all.filter((k) => k.program?.agent)).map((k) => readWindows(k.labels));
  const found = windowsNow(live.some((one) => one.length) ? live : [kept.filter((one) => one.resets)], now);
  return { found, keep: JSON.stringify(found) !== JSON.stringify(kept) };
}

// The time a window covers, as { from, to, whole }, with what a sentence calls all of it, or null where nothing says when it resets.
export function timeOf({ id, resets }) {
  const { long, whole } = WINDOWS.find((one) => one.id === id);
  return resets ? { from: resets - long, to: resets, whole } : null;
}

// How `used` percent of something is going against an even pace over { from, to }, or null where it can't be told or is used up,
// which is at `full`. With `weekdays` only Monday to Friday count, so the pace stands still over a weekend:
// { gone, ends, out }. `gone` is the share of the time that has passed, in percent, which is also where an even pace would be.
// `ends` is what it comes to if it goes on like this, and `out` when it runs out where that's clearly before the end.
// One that just began has no `ends`: an hour's work of a week would make any guess of it wild.
const TELLS = 0.1;
// From here to there the end is close enough to all of it that saying which side it's on would be a guess.
const EVEN = [97, 103];
export function paceOf({ used, from, to, weekdays = false, full = 100 }, now) {
  const spans = weekdays ? weekdaysIn(from, to) : [[from, to]],
    sum = (until) => spans.reduce((all, [start, end]) => all + Math.max(0, Math.min(end, until) - start), 0),
    gone = sum(now) / sum(to);
  if (now < from || now > to || used >= full) return null;
  if (gone < TELLS) return { gone: gone * 100, ends: null, out: null };
  const ends = used / gone;
  return { gone: gone * 100, ends, out: ends > (EVEN[1] * full) / 100 ? after(spans, (sum(now) * full) / used) : null };
}
// Each Monday to Friday between two midnights, as [start, end]. By the calendar, since a day the clocks change isn't 24 hours.
function weekdaysIn(from, to) {
  const days = [];
  for (let day = from; day < to;) {
    const d = new Date(day),
      next = d.setDate(d.getDate() + 1);
    if (dayIndex(day) < 5) days.push([day, next]);
    day = next;
  }
  return days;
}
// The moment that much of the spans' time has passed.
function after(spans, time) {
  for (const [start, end] of spans) {
    if (time < end - start) return start + time;
    time -= end - start;
  }
  return spans.at(-1)[1];
}
// "under", "even", "over", or null while it's too early to tell.
export const sideOf = ({ ends }) =>
  ends === null ? null : ends < EVEN[0] ? "under" : ends > EVEN[1] ? "over" : "even";

// The line under a window's bar. `soon` writes the moment it runs out.
export function windowLine({ used }, pace, { whole }, soon) {
  const passed = `${Math.floor(pace.gone)}% of ${whole} gone`,
    side = sideOf(pace);
  if (!used) return `${passed}, nothing used yet`;
  return side === null
    ? passed
    : `${passed}, ${side === "over" ? `on pace to run out ${soon(pace.out)}` : side === "even" ? "about even" : `on pace to end at ${Math.round(pace.ends)}%`}`;
}
// What a bar and the mark on it come to, as a tooltip (tip-face.js): how it stands first, then what's gone of the time and of the
// limit. `uses` is the limit's line, and `over` one that's past its aim already. A tenth off is still "a little".
export function markTip(pace, { passed, uses, over = false }) {
  const little = pace.ends > 90 && pace.ends < 110;
  return {
    title: over
      ? "Past what you aimed for"
      : ({
          under: little ? "A little room to spare" : "Room to spare",
          even: "About even",
          over: little ? "Going a little too fast to last" : "Going too fast to last",
        }[sideOf(pace)] ?? "Too early to say where this ends"),
    under: ["The line on the bar is the time gone"],
    rows: [{ label: passed, value: `${Math.floor(pace.gone)}%` }, uses].filter(Boolean),
  };
}

// "2h 46m", "3d 3h" or "12m", to the nearest minute and never none.
export const until = (at, now) => duration(Math.max(1, Math.round((at - now) / 60_000)) * 60_000);

// "3:40pm" today and "Wed 9:00pm" on another day.
export const whenSoon = (at, now = Date.now()) =>
  daysAgo(at, now) >= 0 ? clock(at) : `${longDay(at).slice(0, 3)} ${clock(at)}`;

// ---- the week, from Monday

export function mondayOf(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
// Which day of it, from 0 for Monday.
export const dayIndex = (at) => (new Date(at).getDay() + 6) % 7;

// ---- a budget in dollars

// One as someone types it, as { aim, limit, every }: "250" for a week, "300 month", or "300 500 month" with the most you may
// spend after what you aim for. 0 takes it away, and null is no budget at all.
export function budgetIn(words) {
  const [, first, second, every = "week"] =
    /^\$?(\d[\d,]*(?:\.\d+)?)(?: +\$?(\d[\d,]*(?:\.\d+)?))?(?: +(week|month))?$/.exec(String(words).trim()) ?? [];
  const [aim, limit] = [first, second]
    .filter(Boolean)
    .map((one) => Number(one.replaceAll(",", "")))
    .sort((a, b) => a - b);
  return first === undefined || Number.isNaN(aim) || (aim === 0 && second)
    ? null
    : aim && { aim, limit: limit > aim ? limit : null, every };
}
// The week or month `now` is in, from its first midnight to the next one's.
export function periodOf(every, now) {
  const d = new Date(now),
    from = every === "month" ? new Date(d.getFullYear(), d.getMonth(), 1) : new Date(mondayOf(now)),
    to = new Date(from);
  if (every === "month") to.setMonth(to.getMonth() + 1);
  else to.setDate(to.getDate() + 7);
  return { from: from.getTime(), to: to.getTime() };
}

// Where the budget is kept, and what's been spent of it so far, as Home last counted it: { every, from, dollars, at }. A plain
// number is a week's, from before there were others.
export const BUDGET = "tc.home.budget",
  SPENT = "tc.home.spent";
export const budgetOf = (it) => (typeof it === "number" ? { aim: it, limit: null, every: "week" } : (it ?? null));
// What was spent of a budget, or null with nothing counted in this week or month yet. One from before 12/25 doesn't say when.
export const spentOf = ({ every }, spent, now) =>
  spent?.every === every && spent.from === periodOf(every, now).from ? { ...spent, at: spent.at ?? now } : null;
// The two as one of the ring's limits, or null with no budget or nothing counted.
export function budgetLimit(budget, all, now) {
  const it = budgetOf(budget),
    spent = it && spentOf(it, all, now);
  if (!spent) return null;
  return {
    id: it.every,
    name: `This ${it.every}`,
    used: Math.floor(standing(it, spent.dollars, now).used + 1e-9),
    resets: null,
    says: `About ${dollars(spent.dollars)} of ${dollars(it.aim)}`,
  };
}

// How a budget stands: { used, over, beyond, pace, to }. `used` is in percent of the aim, and past it `over` is by how many dollars and
// the pace is against the limit. `beyond` is how far it is from the aim to the limit, from 0 to 1.
export function standing({ aim, limit, every }, spent, now) {
  const time = periodOf(every, now),
    used = (spent / aim) * 100,
    past = spent >= aim,
    full = past && limit ? (limit / aim) * 100 : 100;
  return {
    used,
    over: past ? spent - aim : null,
    beyond: past && limit ? Math.min(1, (spent - aim) / (limit - aim)) : 0,
    pace: paceOf({ used, ...time, weekdays: true, full }, now),
    to: time.to,
  };
}
// The line under a budget's bar.
export function budgetLine({ aim, limit }, spent, { over, pace, to }, now) {
  const again = `Starts again ${shortDay(to)}.`;
  if (limit && spent >= limit) return `${by(spent - limit, "over your", limit)} limit. ${again}`;
  if (over !== null && !limit) return `${by(over, "over your", aim)}. ${again}`;
  const { gone, ends, out } = pace,
    began = over !== null ? by(over, "past your", aim) : `${Math.floor(gone)}% of weekdays gone`;
  if (!spent) return `${began}, nothing spent yet`;
  return ends === null
    ? began
    : `${began}, on pace ${out ? `to reach ${dollars(limit && over !== null ? limit : aim)} ${soonDay(out, now)}` : `for about ${dollars((aim * ends) / 100)}`}`;
}
const by = (over, words, of) =>
  (Math.round(over) ? `About ${dollars(over)} ${words}` : "Right at your") + ` ${dollars(of)}`;
// "Dec 23", and in a sentence "today", "tomorrow" or "on Dec 23".
export const shortDay = (at) => longDay(at).replace(/^\w+, (\w{3})\w*/, "$1");
const soonDay = (at, now) => ["today", "tomorrow"][-daysAgo(at, now)] ?? `on ${shortDay(at)}`;

// "$1,460"
export const dollars = (n) => `$${thousands(Math.round(n))}`;
