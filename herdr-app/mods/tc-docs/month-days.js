// What Activity's month says, worked out from the log and drawn by activity-month.js. No Herdr imports of its own, so Node can test it.

import { dayOf } from "./shared/activity.js";
import { isStatus, sentences } from "./shared/gist.js";
import { shippedIn } from "./shared/shipped.js";
import { shippedAs } from "./shared/stories.js";
import { later } from "./activity-week.js";

const NAMES = "January February March April May June July August September October November December".split(" ");
export const monthStart = (at, months = 0) => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth() + months, 1).getTime();
};
export const monthWords = (at) => `${NAMES[new Date(at).getMonth()]} ${new Date(at).getFullYear()}`;

const mondayOf = (at) => later(at, -((new Date(at).getDay() + 6) % 7));
const dated = (at) => `${NAMES[new Date(at).getMonth()].slice(0, 3)} ${new Date(at).getDate()}`;
// The weeks the month that starts at `start` is in, from Monday, each seven of { at, day, number, is, out }: `out` is a day of the month before or after.
export const weeksIn = (start, now) => weeksFrom(mondayOf(start), monthStart(start, 1), now, start);
function weeksFrom(first, end, now, start = first) {
  const today = dayOf(now),
    weeks = [];
  for (let at = first; at < end; at = later(at, 7))
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const one = later(at, i),
          d = new Date(one),
          day = dayOf(one);
        return {
          at: one,
          day,
          number: d.getDate() === 1 ? dated(one) : String(d.getDate()),
          is: day === today ? "today" : one > now ? "ahead" : "past",
          out: one < start || one >= end,
        };
      }),
    );
  return weeks;
}
// The weeks for this month. One that hasn't come to its fourth week yet goes on with the one before it, or on the first there would be one day to see,
// and it ends at this week, since the rest of it is empty.
const LEAST = 4;
const fourFrom = (now) => later(mondayOf(now), 7 * (1 - LEAST));
// "December and January", or "Dec and Jan" where there's little room.
export const youngWords = (now, short) =>
  [fourFrom(now), now].map((at) => NAMES[new Date(at).getMonth()].slice(0, short ? 3 : undefined)).join(" and ");
export const isYoung = (now) => fourFrom(now) < mondayOf(monthStart(now));
export function weeksNow(now) {
  if (!isYoung(now)) return weeksIn(monthStart(now), now);
  const weeks = weeksFrom(fourFrom(now), later(mondayOf(now), 7), now);
  weeks[0][0].number = dated(weeks[0][0].at); // So it says which month that is.
  return weeks;
}

// What a day came to, for the month and the week alike: { shipped, wrong, says, things }. `says` is what the day was about, in one sentence, from
// its biggest story, or `words`, HQ's own few or the retro's recap of the day (wordsOn), and `things` are the next ones, or the recap's highlights. What you asked for weighs the most, since that's what
// you remember a day by, though what came of it is said before what was only asked for. A commit's number or how CI goes means nothing days later, and what came of an ask has to stand alone, with
// nothing it points back at.
const CHATTER =
    /\b(?=[a-f]*\d)[0-9a-f]{7,}\b|\bCI\b|\bpushed to main\b|\bcommits?\b|\bon the plan\b|\bthings on your list\b|\bwill\b|https?:/i,
  BACK = /\b(?:it|them|these|those|this|that|your list|on its way|picked)\b|…$/i,
  SAYS = /\b(?:is|are|was|were|has|have|can|now|no longer|scrolls?|opens?|shows?|says?|stays?|keeps?)\b/i, // Something happens in it, or it's only a list of parts.
  ASK = 3, // As much as that many places of the app.
  WHOLE = 6, // Words, or it's only a piece of an answer.
  THINGS = 3;
export const oneSentence = (says) => sentences(says ?? "")[0] ?? "";
const isNews = (words) => Boolean(words) && !CHATTER.test(words) && !isStatus(words),
  isAlone = (words) => isNews(words) && !BACK.test(words) && SAYS.test(words) && words.split(" ").length >= WHOLE;
const shipsIn = ({ entries }) => entries.filter(({ kind }) => kind === "shipped");
const sizeOf = (story) => ASK * story.asks.length + new Set(story.areas).size + shipsIn(story).length;
function newsOf(story) {
  const ships = shipsIn(story).map((entry) => oneSentence(shippedAs(entry))),
    came = oneSentence(story.came);
  if (story.kind === "wrong") return ships.find(isNews) ?? ""; // Only what it shipped before that.
  return story.asks.length && isAlone(came) ? came : (ships.find(isNews) ?? "");
}
const askOf = ({ kind, asks: [ask] }) =>
  kind !== "wrong" && ask && isNews(ask.title) && !ask.title.includes("?") ? ask.title : "";
const bare = (words) => words.replace(/(?<!\.)\.$/, ""); // Some end in a full stop and some don't.
const titleOf = (story) => oneSentence(story.kind === "wrong" ? shippedAs(shipsIn(story)[0]) : story.title);
// Only until it has what a day shows. Every story's line was written out before, twice for some, and with a week of a busy log that took so long
// that Herdr stopped it halfway, at half a second, and each draw of Activity began it again (2026-12-25).
export function digestOf(entries, stories = [], words = null) {
  const counts = { shipped: shippedIn(entries).length, wrong: entries.filter(({ kind }) => kind === "wrong").length };
  if (words?.recap) {
    const { theme, highlights = [] } = words.recap;
    return { ...counts, says: bare(theme), things: highlights.map(({ says }) => says).slice(0, THINGS) };
  }
  const told = stories
      .filter((story) => story.kind === "shipped" || story.kind === "done" || shipsIn(story).length > 0)
      .map((story) => ({ story, size: sizeOf(story) }))
      .sort((a, b) => b.size - a.size)
      .map(({ story }) => story),
    lines = new Set();
  // True once there's enough.
  const add = (one) => {
    const line = bare(oneSentence(one));
    if (line) lines.add(line);
    return lines.size > THINGS;
  };
  if (!add(words?.now ?? "")) {
    const quiet = [];
    const isEnough = told.some((story) => {
      const news = newsOf(story);
      if (!news) quiet.push(story);
      return add(news);
    });
    if (!isEnough) quiet.some((story) => add(askOf(story)));
  }
  if (!lines.size && told.length) lines.add(bare(titleOf(told[0])));
  const [says = "", ...things] = lines;
  return { ...counts, says, things };
}
// The same for several projects of a day, each as it was kept, the one that shipped most first. Null with none of them.
export function togetherOf(digests) {
  if (digests.length < 2) return digests[0] ?? null;
  const all = digests.toSorted((a, b) => b.shipped - a.shipped),
    sum = (key) => all.reduce((n, one) => n + one[key], 0),
    [says = "", ...rest] = [...all.map((one) => one.says), ...all.flatMap(({ things }) => things)].filter(Boolean);
  return { shipped: sum("shipped"), wrong: sum("wrong"), says, things: rest.slice(0, THINGS) };
}
export const byDay = (entries) => Map.groupBy(entries, ({ at }) => dayOf(at));
