// The front page of the doc called Today, as facts: what bin/today.mjs keeps for it in the file, in a comment no reader shows, and which of
// it comes first at an hour of the day. tc-docs/today-front.js draws it. It calls nothing of Herdr's, so Node can test it and write it.
//
// The file says the same in plain Markdown, so a phone, a session and a day before it need none of this. A file without it is drawn as any
// other doc.

import { plain } from "./markdown.js";

export const STARTS = 5; // The hour a day begins at, as bin/today.mjs and the retro have it.
const HOUR = 3_600_000;
// How many stories it tells: a large one, and three small ones under it.
export const SMALL = 3,
  TOLD = 1 + SMALL;

// On a line of its own, and not always the last: a part someone wrote by hand can stand under it.
const KEPT = /(?:\r?\n)*^<!-- today (\{.*\}) -->[ \t]*\r?$/gm;
// What's kept in a page, or null for one that has none or half of it.
export function frontIn(text) {
  const [, kept] = (text.includes("<!-- today {") && [...text.matchAll(KEPT)].at(-1)) || [];
  if (!kept) return null;
  try {
    const front = JSON.parse(kept);
    return Array.isArray(front.stories) && Array.isArray(front.went) ? front : null;
  } catch {
    return null;
  }
}
export const withoutFront = (text) => (text.includes("<!-- today {") ? text.replace(KEPT, "") : text);
// A title with --> in it would end the comment early, so none of its signs stands there as itself.
export const withFront = (text, front) =>
  front
    ? `${withoutFront(text).trimEnd()}\n\n<!-- today ${JSON.stringify(front).replace(/[<>]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`)} -->\n`
    : text;

// ---- HQ's own parts

export const AWAY = "While you were away";

const ITEM = /^\s{0,3}(?:[-*+]|\d+[.)])\s+/,
  LINK = /(?<!!)\[((?:[^[\]\\]|\\.)*)\]\((?:<([^<>]*)>|((?:[^()\s<>]|\([^()\s<>]*\))+))[^)]*\)/;
// The lines under one of a page's headings, as { says, link }: the first link in one is where it goes, or null.
export function linesUnder(text, name) {
  const lines = withoutFront(text).replace(/\r/g, "").split("\n"),
    is = (line) => /^## (.+?)\s*$/.exec(line)?.[1].replaceAll("’", "'").toLowerCase() === name.toLowerCase(),
    from = lines.findIndex(is);
  if (from < 0) return [];
  const rest = lines.slice(from + 1),
    to = rest.findIndex((line) => /^#{1,2} /.test(line)),
    items = [];
  let ended = true;
  for (const line of to < 0 ? rest : rest.slice(0, to)) {
    if (!line.trim()) ended = true;
    else if (ended || ITEM.test(line)) {
      items.push(line.replace(ITEM, ""));
      ended = false;
    } else items[items.length - 1] += ` ${line.trim()}`;
  }
  return items.map((words) => {
    const [, , wrapped, bare] = LINK.exec(words) ?? [];
    return { says: plain(words), link: wrapped ?? bare ?? null };
  });
}

// ---- the hour

// Morning is what happened while you slept and what's first, the day is what just went live and what to try, and late it's what the day came
// to and what tonight will do. The day goes on past midnight, until the next one begins.
const NOON = 11,
  LATE = 21;
export function partOfDay(at) {
  const hour = new Date(at).getHours();
  return hour >= STARTS && hour < NOON ? "morning" : hour >= NOON && hour < LATE ? "day" : "night";
}
// The same parts in the order they're read then. A part with nothing in it isn't drawn, and two in one row share it.
export const ORDER = {
  morning: ["lead", ["first", "way"], "stories", "decided", ["try", "read"], "hours"],
  day: ["lead", "stories", "decided", ["try", "way"], "hours", "read"],
  night: ["hours", "lead", ["way", "tomorrow"], "stories", "decided", ["try", "read"]],
  past: ["lead", "stories", "hours"],
};

// How many went live in each hour of a day, from the hour it begins, with their titles: 24 of { hour, titles }. `went` is [minutes in, title].
export function hoursOf(went) {
  const hours = Array.from({ length: 24 }, (_, i) => ({ hour: (STARTS + i) % 24, titles: [] }));
  for (const [minutes, title] of went) hours[Math.floor(minutes / 60)]?.titles.push([minutes, title]);
  return hours;
}
export const minutesIn = (at, began) => Math.floor((at - began) / 60_000);
// The hour the most went live in, or null where that's no more than one.
export function busiest(hours) {
  const most = Math.max(...hours.map(({ titles }) => titles.length));
  return most > 1 ? hours.find(({ titles }) => titles.length === most) : null;
}

// ---- while you slept

const SLEEP = 4 * HOUR,
  EVENING = 9 * HOUR, // It can begin this long before a day does,
  LATEST = 7 * HOUR; // and end this long into it.
// From when to when you were away in the night before the day that `began`, by the times you did something, or null where you weren't, or nothing says so.
// `to` is null while you still are.
export function sleptIn(acts, began, now) {
  const from = began - EVENING,
    till = Math.min(now, began + LATEST),
    all = [...new Set(acts)].filter((at) => at <= now).sort((a, b) => a - b);
  let best = null;
  for (const [i, at] of all.entries()) {
    const next = all[i + 1] ?? null,
      long = Math.min(next ?? now, till) - Math.max(at, from); // Only the night's part of it, or a long afternoon would be one.
    if (long >= SLEEP && long > (best?.long ?? 0) && !(next > began + LATEST)) best = { from: at, to: next, long };
  }
  return best && { from: Math.max(best.from, from), to: best.to }; // What went live in the evening before it isn't the night's.
}
