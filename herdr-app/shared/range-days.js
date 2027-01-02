// Which days a recap is of (range-told.js): the words somebody asked for them in, as the days from and to, and what those days are called. By the
// calendar and not in milliseconds, since a day the clocks change on isn't 24 hours. It calls nothing of Herdr's.

import { dayOf } from "./activity.js";
import { longDay } from "./format.js";
import { PERIODS, WEEK, daysSay } from "./periods.js";

export const midnight = (day) => new Date(`${day}T00:00`).getTime();
export function later(day, by) {
  const at = new Date(`${day}T12:00`);
  return dayOf(at.setDate(at.getDate() + by));
}
const yearOf = (at) => new Date(at).getFullYear(),
  dateOf = (at) => longDay(at).replace(/^\w+, /, ""),
  monthFrom = (at, by = 0) => dayOf(new Date(yearOf(at), new Date(at).getMonth() + by, 1)),
  isDay = (words) => /^\d{4}-\d\d-\d\d$/.test(words) && dayOf(Date.parse(`${words}T12:00`)) === words;
// Up to today, as Activity has a week, so neither is empty on a Monday or on the first.

export function daysIn(from, to) {
  const days = [];
  for (let day = from; day <= to; day = later(day, 1)) days.push(day);
  return days;
}

// The days that are one press away in Activity, and a word in a terminal.
const NAMED = {
  week: (now) => [later(dayOf(now), 1 - WEEK), dayOf(now)],
  "last-week": (now) => [later(dayOf(now), 1 - 2 * WEEK), later(dayOf(now), -WEEK)],
  month: (now) => [later(dayOf(now), 1 - PERIODS.month), dayOf(now)],
  "last-month": (now) => [monthFrom(now, -1), later(monthFrom(now), -1)],
};
export const RANGES = [
  { id: "week", says: "This week" },
  { id: "last-week", says: "Last week" },
  { id: "month", says: `Last ${daysSay(PERIODS.month)}` },
  { id: "last-month", says: "Last month" },
];
// { from, to } of words like "week", "2026-11", "2026-12-22" or two of those, in either order and never past today, or null for any others.
export function rangeAsked(words, now = Date.now()) {
  const [one = "week", ...rest] = words,
    today = dayOf(now),
    [, month] = /^(\d{4}-\d\d)$/.exec(one) ?? [];
  let days = null;
  if (!rest.length && Object.hasOwn(NAMED, one)) days = NAMED[one](now);
  else if (!rest.length && month && isDay(`${month}-01`))
    days = [`${month}-01`, later(monthFrom(midnight(`${month}-01`), 1), -1)];
  else if (rest.length < 2 && [one, ...rest].every(isDay)) days = [one, rest[0] ?? one].sort();
  if (!days || days[0] > today) return null;
  return { from: days[0], to: days[1] > today ? today : days[1] };
}

// What some days are called: "Tuesday, December 22", "December 22 to 28", "November 30 to December 6", or "November 2026" for the whole of one. The
// year is there where it isn't this one.
export function rangeName(from, to, now = Date.now()) {
  const [first, last] = [midnight(from), midnight(to)],
    isYear = yearOf(first) === yearOf(last),
    year = isYear && yearOf(last) === yearOf(now) ? "" : `, ${yearOf(last)}`;
  if (from === to) return `${longDay(first)}${year}`;
  if (from === monthFrom(first) && later(to, 1) === monthFrom(first, 1))
    return `${dateOf(first).split(" ")[0]} ${yearOf(first)}`;
  const end = from.slice(0, 7) === to.slice(0, 7) ? new Date(last).getDate() : dateOf(last);
  return `${dateOf(first)}${isYear ? "" : `, ${yearOf(first)}`} to ${end}${year}`;
}
