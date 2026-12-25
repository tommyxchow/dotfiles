// What Activity's month says, worked out from the log and drawn by activity-month.js. No Herdr imports of its own, so Node can test it.

import { dayOf } from "./shared/activity.js";
import { sentences } from "./shared/gist.js";
import { shippedIn } from "./shared/shipped.js";
import { shippedAs } from "./shared/stories.js";
import { later } from "./activity-week.js";

const NAMES = "January February March April May June July August September October November December".split(" ");
export const monthStart = (at, months = 0) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth() + months, 1).getTime();
};
export const monthWords = (at) => `${NAMES[new Date(at).getMonth()]} ${new Date(at).getFullYear()}`;

// The weeks the month that starts at `start` is in, from Monday, each seven of { at, day, number, is, out }: `out` is a day of the month before or after.
export function weeksIn(start, now) {
  const end = monthStart(start, 1),
    today = dayOf(now),
    weeks = [];
  for (let at = later(start, -((new Date(start).getDay() + 6) % 7)); at < end; at = later(at, 7))
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const one = later(at, i),
          d = new Date(one),
          day = dayOf(one);
        return {
          at: one,
          day,
          number: d.getDate() === 1 ? `${NAMES[d.getMonth()].slice(0, 3)} 1` : String(d.getDate()),
          is: day === today ? "today" : one > now ? "ahead" : "past",
          out: one < start || one >= end,
        };
      }),
    );
  return weeks;
}

// What the month keeps of a day, from its entries: { shipped, wrong, says }, where `says` is the last thing shipped by the session that shipped the most
// places of the app, in one sentence, and one that says what changed where there is one: a commit's number or how CI goes means nothing
// days later. HQ's own few words on the day take its place where there are any.
const CHATTER = /\b(?=[a-f]*\d)[0-9a-f]{7,}\b|\bCI\b/;
export const oneSentence = (says) => sentences(says)[0] ?? "";
export function digestOf(entries) {
  const shipped = entries.filter(({ kind }) => kind === "shipped"),
    size = (some) => some.reduce((sum, { areas }) => sum + Math.max(1, areas?.length ?? 0), 0);
  const [most = []] = [...Map.groupBy(shipped, ({ by }) => by?.toLowerCase()).values()].sort(
      (a, b) => size(b) - size(a),
    ),
    newest = (some) => some.toSorted((a, b) => b.at - a.at).map(shippedAs),
    says = [...newest(most), ...newest(shipped)];
  return {
    shipped: shippedIn(entries).length,
    wrong: entries.filter(({ kind }) => kind === "wrong").length,
    says: oneSentence(says.find((words) => !CHATTER.test(words)) ?? says[0] ?? ""),
  };
}
export const byDay = (entries) => Map.groupBy(entries, ({ at }) => dayOf(at));
