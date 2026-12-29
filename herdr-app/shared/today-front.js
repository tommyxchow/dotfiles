// The front page of the doc called Today, as facts: what bin/today.mjs keeps for it in the file, in a comment no reader shows, and which of
// it comes first at an hour of the day. tc-docs/today-front.js draws it. It calls nothing of Herdr's, so Node can test it and write it.
//
// The file says the same in plain Markdown, so a phone, a session and a day before it need none of this. A file without it is drawn as any
// other doc.

import { DAYS, clock, count, daysAgo, longDay } from "./format.js";
import { hash, imagesIn, plain } from "./markdown.js";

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
    if (
      front.plan &&
      (!Array.isArray(front.plan.items) ||
        front.plan.items.some((step) => typeof step?.says !== "string") ||
        (front.plan.goal != null && typeof front.plan.goal !== "string"))
    )
      return null;
    return Array.isArray(front.stories) && Array.isArray(front.went) ? front : null;
  } catch {
    return null;
  }
}
// One that was cut off goes too, or it would be read as part of what stands above it. Only its own line, and only one that starts as they all do, since
// words someone wrote can stand under it or have the same sign in them.
const HALF = /^<!-- today \{"stories":(?!.*-->).*$/gm;
export const withoutFront = (text) => (text.includes("<!-- today {") ? text.replace(KEPT, "").replace(HALF, "") : text);
// For the reader, leave every newline where it is: a link can name a line by number.
export const blankFront = (text) => text.replace(KEPT, (part) => part.slice(0, part.indexOf("<")));
// A title with --> in it would end the comment early, so none of its signs stands there as itself.
export const withFront = (text, front) =>
  front
    ? `${withoutFront(text).trimEnd()}\n\n<!-- today ${JSON.stringify(front).replace(/[<>]/g, (c) => `\\u00${c.charCodeAt(0).toString(16)}`)} -->\n`
    : text;

// ---- HQ's own parts

export const AWAY = "While you were away",
  TIP = "For you"; // The one thing a day's retro says to you.
// The page and the writer recognize the same news across changes of date, counts and pictures elsewhere.
export const OPENED_AWAY = "tc.docs.away";
export const awayEdition = (lines) => (lines.length ? hash(JSON.stringify(lines)) : "");

const ITEM = /^\s{0,3}(?:[-*+]|\d+[.)])\s+/,
  LINK = /(?<!!)\[((?:[^[\]\\]|\\.)*)\]\((?:<([^<>]*)>|((?:[^()\s<>]|\([^()\s<>]*\))+))[^)]*\)/;
// The lines under one of a page's headings, as { says, link }: the first link in one is where it goes, or null. One with pictures has the last of
// them as `picture`, since that's the After, and pictures with no words belong to the line before them.
export function linesUnder(text, name) {
  const lines = withoutFront(text).replace(/\r/g, "").split("\n"),
    is = (line) => /^## (.+?)\s*$/.exec(line)?.[1].replaceAll("’", "'").toLowerCase() === name.toLowerCase(),
    from = lines.findIndex(is);
  if (from < 0) return [];
  const rest = lines.slice(from + 1),
    to = rest.findIndex((line) => /^#{1,2} /.test(line)),
    items = [];
  let isNew = true;
  for (const line of to < 0 ? rest : rest.slice(0, to)) {
    if (!line.trim()) isNew = true;
    else if (isNew || ITEM.test(line)) {
      items.push(line.replace(ITEM, ""));
      isNew = false;
    } else items[items.length - 1] += ` ${line.trim()}`;
  }
  const told = [];
  for (const item of items) {
    const images = imagesIn(item),
      [, , inside, its] = images.at(-1) ?? [],
      picture = inside ?? its,
      words = images.reduce((left, [image]) => left.replace(image, ""), item).trim(),
      [, , wrapped, bare] = LINK.exec(words) ?? [];
    if (words) told.push({ says: plain(words), link: wrapped ?? bare ?? null, ...(picture && { picture }) });
    else if (told.length) told.at(-1).picture = picture;
  }
  return told;
}

export const TOMORROW = "What I'd do tomorrow";
export const goalOf = (says) => /^Goal:\s*(.+)$/i.exec(says)?.[1];
// Older pages kept the literal line in `next`. A request number belongs to the writer, not the headline.
export function planStep(line) {
  const match = /^Request (\d+):\s*(.+)$/i.exec(line.says);
  return match ? { ...line, number: Number(match[1]), says: match[2] } : line;
}
export function tomorrowIn(text) {
  const lines = linesUnder(text, TOMORROW),
    goal = goalOf(lines[0]?.says),
    steps = lines.slice(goal ? 1 : 0).map(planStep);
  return { goal, steps };
}

// ---- what leads

const FITS = 90, // As long as a headline gets, which is three lines of a wide page and four of the narrowest.
  THOUGHT =
    /(?::|;| [–—]) +|, +(?=(?:about|after|and|as|because|but|even|or|since|so|when|where|which|while|with|without)\b)/g,
  COMMIT = /\b(?=[a-f]*\d)(?=\d*[a-f])[0-9a-f]{7,40}\b/;
// What of a story's picture is worth showing: the whole one large, and small the spot its agent picked. A strip, like one row of a list, says nothing
// at either size, so that's as good as none.
const THIN = 100,
  STRIP = 5;
export const seenOf = (picture, isSmall = false) =>
  (isSmall ? [picture?.small, picture] : [picture, picture?.small]).find((one) => {
    const [wide, high] = one?.view?.slice(2) ?? one?.size ?? [];
    return one && (!wide || (high >= THIN && wide / high <= STRIP));
  }) ?? null;

const upper = (words) => words.charAt(0).toUpperCase() + words.slice(1),
  /** @param {string} words */
  isEnded = (words) => /[.!?…]["”’)]*$/.test(words);
export const ended = (words) => (isEnded(words) ? words : `${words}.`);
// Some words as a headline and the rest of them, { title, rest }, or null for what can't be one: a question, which says nothing happened, a commit's
// name, and what's too long with no thought that ends in time. It's never cut in the middle of one.
export function headlineIn(words) {
  const all = words.trim().replace(/\.$/, "");
  if (!all || /[?…]["”’)]*$/.test(all) || COMMIT.test(all)) return null;
  if (all.length <= FITS) return { title: all, rest: "" };
  const ends = [...all.matchAll(THOUGHT)].filter(
      ({ index }) => index <= FITS && all.slice(0, index).split(" ").length > 2,
    ),
    at = ends.find(([sign]) => !sign.startsWith(",")) ?? ends.at(-1);
  if (!at) return null;
  return { title: all.slice(0, at.index), rest: ended(upper(all.slice(at.index + at[0].length))) };
}
// As much of some words as `most` letters have room for, up to where a sentence or a thought ends, and with three dots only where none does.
export function sentencesIn(words, most) {
  const all = words.trim();
  if (all.length <= most) return all && ended(all);
  const first = all.slice(0, most + 1),
    at = Math.max(first.search(/[.!?] (?!.*[.!?] )/) + 1, 0) || first.lastIndexOf(", ");
  return at > most / 4 ? ended(first.slice(0, at)) : `${all.slice(0, most).replace(/\s+\S*$/, "")}…`;
}

// ---- while you were away

const AWAY_LEAST = 45 * 60_000,
  JUST = HOUR, // Words written this soon after you came back are about the time before that.
  DAY = 24 * HOUR;
// From when to when you were away, by the times you did something and when it was written: the quiet stretch it was written in, or the last one before
// it for words written as you came back. It goes by how things stood at the writing, so a quiet hour after it changes nothing. Written just as you left,
// it's the stretch that began then. `to` is null while you still are, and it's null where nothing says you were.
export function awayIn(acts, wrote, now) {
  const all = [...new Set(acts)].filter((at) => at <= now).sort((a, b) => a - b),
    lastBy = (till) => all.findLastIndex((from, i) => from <= wrote && (all[i + 1] ?? till) - from >= AWAY_LEAST),
    then = all.findLastIndex((from, i) => from <= wrote && Math.min(all[i + 1] ?? wrote, wrote) - from >= AWAY_LEAST),
    isIts = then >= 0 && wrote - (all[then + 1] ?? wrote) < JUST,
    at = isIts ? then : lastBy(now);
  return at < 0 ? null : { from: all[at], to: all[at + 1] ?? null };
}
// "12:40am to 8:57am", with the days where it went on for longer than one.
export function awaySays({ from, to }, now = Date.now()) {
  const isLong = (to ?? now) - from > DAY * 0.8,
    said = (at) => `${isLong ? `${DAYS[new Date(at).getDay()]} ` : ""}${clock(at)}`;
  return to ? `${said(from)} to ${said(to)}` : `since ${said(from)}`;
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

export function leftOff(day, now = Date.now()) {
  const then = new Date(`${day}T12:00`),
    ago = daysAgo(then, now - STARTS * HOUR);
  return ago === 1 ? "Yesterday" : `You left off on ${ago < 7 ? DAYS[then.getDay()] : longDay(then)}`;
}

// Enough to fill the front page is one lead and its three smaller stories.
export function earlyOn(front, phase, agents, changed) {
  if (phase === "past" || front.stories.length >= TOLD) return "";
  const live = front.went.length,
    soFar = live
      ? `${count(live, "change")} live`
      : agents
        ? `${count(agents, "agent")} at work`
        : front.under_way
          ? `${count(front.under_way, "request")} under way`
          : "nothing live yet",
    next = live ? "New changes appear here as they go live." : "Changes appear here as they go live.";
  return `So far today: ${soFar}. ${next}${changed ? ` Updated ${clock(changed)}.` : ""}`;
}
// The same parts in the order they're read then: what happened, then what's next. Home has the day so far as a chart, so here only a day that's over has one. A part with nothing in it isn't drawn, and two in one row share it.
export const ORDER = {
  morning: ["lead", "stories", ["first", "way"], "day", "away", "decided", ["try", "read"]],
  day: ["lead", "stories", "day", "away", "decided", ["try", "way"], "read"],
  night: ["lead", "stories", "day", "away", ["way", "tomorrow"], "decided", ["try", "read"]],
  past: ["lead", "stories", "day", "hours"],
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
