// The commit grid: a square a day for the last weeks, this one last. No Herdr imports of its own, so Node can test it.

import { dayOf } from "./shared/activity.js";
import { count as counted, longDay, thousands } from "./shared/format.js";
import { mondayOf } from "./shared/usage.js";

// About four months, which is as many as fit the narrowest column with squares that are easy to point at.
export const WEEKS = 16;
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// By the calendar and not in milliseconds, since a day the clocks change on isn't 24 hours.
const later = (at, days) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};
export const firstMonday = (now) => later(mondayOf(now), -7 * (WEEKS - 1));

// The weeks, oldest first, as { month, days: [{ day, at, is, count, repos }] } with the days from Monday. The `days` it
// takes are what commits.mjs found, by day and then by repo. `month` is set where one starts, and on the first week, and
// `repos` has the most first.
// Once for each reading and day, since three parts of the page ask at each draw.
const kept = new WeakMap();
export function weeksOf(days, now) {
  const today = dayOf(now),
    was = kept.get(days);
  if (was?.today === today) return was.weeks;
  const weeks = weeksFrom(days, now, today);
  kept.set(days, { today, weeks });
  return weeks;
}
function weeksFrom(days, now, today) {
  const from = firstMonday(now);
  return Array.from({ length: WEEKS }, (_, w) => {
    const week = Array.from({ length: 7 }, (_, d) => {
      const at = later(from, w * 7 + d),
        day = dayOf(at),
        is = day === today ? "today" : at > now ? "ahead" : "past";
      const repos =
        is === "ahead" ? [] : Object.entries(days[day] ?? {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      return { day, at, is, repos, count: repos.reduce((sum, [, n]) => sum + n, 0) };
    });
    const last = new Date(week[6].at);
    return { month: w === 0 || last.getDate() <= 7 ? SHORT[last.getMonth()] : null, days: week };
  });
}
export const countOf = ({ days }) => days.reduce((sum, { count }) => sum + count, 0);

// How strong a day's square is, from 0 for none to 4. Each step holds about a quarter of the days with commits, so one huge
// day can't wash out the others, and the busiest day is always the strongest, even when it's the only one.
export function strengths(weeks) {
  const counts = weeks
      .flatMap(({ days }) => days.map(({ count }) => count))
      .filter(Boolean)
      .sort((a, b) => a - b),
    most = counts.at(-1);
  const cuts = [0.25, 0.5, 0.75].map((part) => counts[Math.floor(part * (counts.length - 1))]);
  return (count) => (!count ? 0 : count === most ? 4 : 1 + cuts.filter((cut) => count > cut).length);
}

// The same for commits, by how many there are: each of the four steps stands for the same number of times more than the one before it, up to the busiest
// day of `weeks`. With 600 that's from 5, 25 and 125 on, and with 9 from 2, 4 and 6. Home's grid and its projects' weeks share one, so a green says as
// much on both, and a day with 100 and one with 600 differ, which they don't by quarters once a week is all busy.
export function shadesOf(weeks) {
  const most = Math.max(1, ...weeks.flatMap(({ days }) => days.map(({ count }) => count))),
    times = most ** (1 / 4);
  return (count) => (count ? 4 - [1, 2, 3].filter((n) => count * times ** n < most).length : 0);
}

// What a day's card says: { title, says, rows }. One repo is named in the line, and more get a row each, with the smallest
// as one row past `ROWS`, but never just one of them. A card with five rows is about as tall as the page's top when the
// grid is first in its column, and a taller one would be pushed down over the days.
const ROWS = 4;
export function cardOf({ at, is, count, repos }, now) {
  const year = new Date(at).getFullYear(),
    title = year === new Date(now).getFullYear() ? longDay(at) : `${longDay(at)}, ${year}`;
  const many = counted(count, "commit");
  if (repos.length < 2)
    return {
      title,
      says: count ? `${many} in ${repos[0][0]}` : is === "ahead" ? "Still to come" : "No commits",
      rows: [],
    };
  const shown = repos.length > ROWS + 1 ? repos.slice(0, ROWS) : repos,
    rest = repos.slice(shown.length);
  const rows = rest.length ? [...shown, [`${rest.length} more repos`, rest.reduce((sum, [, n]) => sum + n, 0)]] : shown;
  return { title, says: `${many} in ${repos.length} repos`, rows: rows.map(([name, n]) => [name, thousands(n)]) };
}
