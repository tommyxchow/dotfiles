// The one doc called Today, ~/docs/today/plan.md, which the person catches up from. `activity today` runs this (activity.mjs), and so does
// each line that goes into the activity log.
//
// It's one file, rewritten for the day it's about, so a tab, a link and a comment never point at an old one. Two write in it:
// - This fills in what a program knows: the title, the verdict and three of the lists. It does that anew each time, so they're never behind.
// - HQ writes the rest, and hands it over with the same command, so neither writes over the other.
// Under all of that, in a comment, is what the front page Docs draws of it is told (today-front.mjs), which no other reader shows.
// An earlier day is a version of the file in the history bin/docs-history.mjs keeps, or a copy (`keepDay`) of one that history doesn't have.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dayOf } from "../herdr-app/shared/activity.js";
import { dayFrom } from "../herdr-app/shared/format.js";
import { imagesIn, literal, plain, withoutComments } from "../herdr-app/shared/markdown.js";
import { dayText } from "../herdr-app/shared/day-told.js";
import { headlineOf } from "../herdr-app/shared/stories.js";
import {
  AWAY,
  BETTER,
  TIP,
  TLDR,
  TOMORROW,
  awayEdition,
  blankFront,
  frontIn,
  linesUnder,
  tomorrowIn,
  withFront,
  withoutFront,
} from "../herdr-app/shared/today-front.js";
import { cut } from "../herdr-app/mods/tc-side/summary.mjs";
import { hold } from "./replace-file.mjs";

export const PAGE = "today/plan.md"; // In ~/docs.
const HOUR = 3_600_000;
// The day, like 2026-12-25, that `now` is in, and when that began. It's the retro's too, so what's done after midnight is in the day it began,
// and nobody's page empties while they're up.
export { dayFrom };
export const theDay = (now) => dayOf(dayFrom(now));
// Midnight of that day, from which its page tells it: what went live while the person slept is on the page they wake up to.
export const midnightOf = (now) => new Date(dayFrom(now)).setHours(0, 0, 0, 0);

// The parts in page order. HQ writes those without `of`. Each other part gets its contents from that field in `facts`.
const PARTS = [
  { name: AWAY }, // What to try now, what waits and what nobody checked, each with its picture where it looks different.
  { name: BETTER }, // Each what is different now, what the person can do, a link and a picture: the page's cards.
  { name: "Waits for you", of: "waits" },
  { name: "Being worked on", of: "working" },
  { name: "Rest of today", of: "rest" }, // What HQ's schedule has next (herdr-app/shared/schedule.js), as the front page has it.
  { name: "Tonight", of: "tonight" },
  { name: "Later", of: "later" }, // What has no day yet, or a later one.
  { name: "When you have a few minutes" },
  { name: TOMORROW },
  { name: "The whole day", of: "day" }, // What of it makes sense by itself, by what it was about, and how much more there was (day-told.js).
  { name: "Went live", of: "gone" }, // Its name until 12/29, so a page from before then loses it.
  { name: "Yesterday", of: "before" }, // Its recap (activity.js), once it has one.
  { name: TIP }, // At most one thing a day, which its retro writes.
];
const LISTED = PARTS.findIndex(({ of }) => of === "day");
const SUMS_UP = 4, // How many lines the TL;DR has at most, since that's the day in short,
  LONG = 200; // and how long a line of any part is.
export const UNWRITTEN = "What changed today is here, and it fills itself in.";
// What it said until 12/29 and until 12/31, so no page takes those for words somebody wrote.
const UNTIL_NOW =
  /^(?:Nobody has written the rest of today|Everything that happened today is here, and it fills itself in\.$)/;

const sameName = (a, b) => a.replaceAll("’", "'").toLowerCase() === b.toLowerCase();
const partOf = (name) => PARTS.find((part) => sameName(name, part.name));

// The lines in a fenced code block, by index, and whether each block has its end. One with none is read as words: what is filled in under it would
// be in it, and go in once more each time.
function fencesIn(lines) {
  const inside = new Set();
  let whole = true;
  for (let i = 0; i < lines.length; i++) {
    const [, mark] = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(lines[i]) ?? [];
    if (!mark) continue;
    const end = lines.findIndex((line, at) => {
      const [, shut] = (at > i && /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)) || [];
      return shut?.[0] === mark[0] && shut.length >= mark.length;
    });
    if (end < 0) whole = false;
    else for (; i <= end; i++) inside.add(i);
    if (end >= 0) i = end;
  }
  return { inside, whole };
}
const linesOfFile = (text) =>
  text
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split("\n");
// The verdict, and what wraps from it.
const VERDICT = /^\**verdict:.*(?:\n(?!\s*$|\s*(?:[-*+]|\d+[.)])\s|\s*(?:#|\*\*|```|~~~)).+)*/im;

// { title, lead, parts }: `lead` is all between the verdict and the first heading, and each part { name, body }.
function split(text) {
  let title = "";
  const lines = linesOfFile(withoutFront(text)),
    { inside } = fencesIn(lines),
    lead = [],
    parts = [];
  for (const [i, line] of lines.entries()) {
    const [, name] = (!inside.has(i) && /^## (.+?)\s*$/.exec(line)) || [];
    if (name) parts.push({ name, body: [] });
    else if (parts.length) parts.at(-1).body.push(line);
    else if (!title && /^# /.test(line)) title = line.slice(2).trim();
    else lead.push(line);
  }
  return {
    title,
    lead: lead.join("\n").replace(VERDICT, "").trim(),
    parts: parts.map(({ name, body }) => ({ name, body: body.join("\n").trim() })),
  };
}
function joined({ title, verdict, lead, parts }) {
  const order = (name) => {
    const at = PARTS.findIndex((part) => sameName(name, part.name));
    return at < 0 ? LISTED - 0.5 : at; // One HQ wrote by hand under a name of its own goes over what went live.
  };
  return `${[
    `# ${title}`,
    verdict,
    lead,
    ...parts
      .filter(({ body }) => body)
      .toSorted((a, b) => order(a.name) - order(b.name))
      .map(({ name, body }) => `## ${name}\n\n${body}`),
  ]
    .filter(Boolean)
    .join("\n\n")}\n`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// The month and day in a title, however HQ wrote it, or null.
function dateIn(title) {
  const [, , m, d] = /\b(\d{4})-(\d\d)-(\d\d)\b/.exec(title) ?? [],
    [, sm, sd] = /\b(\d{1,2})\/(\d{1,2})\b/.exec(title) ?? [],
    [, name, nd] = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/i.exec(title) ?? [];
  const month = Number(m ?? sm) || MONTHS.indexOf(name?.toLowerCase()) + 1,
    day = Number(d ?? sd ?? nd);
  return month && day ? { month, day } : null;
}
// The day a page is of, which its title says. A title has no year, so that's the one nearest to when it was `saved`, and with no date in it
// either it's the day it was saved.
export function pageDay(text, saved) {
  return dayOfTitle(split(text).title, saved);
}
function dayOfTitle(title, saved) {
  const date = dateIn(title);
  if (!date) return theDay(saved);
  const year = new Date(saved).getFullYear(),
    years = [-1, 0, 1].map((by) => new Date(year + by, date.month - 1, date.day, 12).getTime());
  return dayOf(years.toSorted((a, b) => Math.abs(a - saved) - Math.abs(b - saved))[0]);
}
const named = (day) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(new Date(`${day}T12:00`));

// It says what it's of and has no count: Home and the Inbox also count an agent that's stuck, which nothing here knows of. And neither
// says "needs you", or Docs would take the page itself for one more thing that does.
const verdictOf = (waits) =>
  `Verdict: ${waits ? "a question or a request waits for you" : "no question or request waits for you"}.`;
// A web address has its own signs already. One of a file is its name as it is.
export const address = (link) =>
  (/^https?:/i.test(link) ? link.replace(/\s/g, "%20") : encodeURI(link).replace(/#/g, "%23").replace(/\?/g, "%3F"))
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
const listOf = (all) =>
  all
    .map(({ title, link, isWhole }) => {
      const words = literal(isWhole ? plain(title) : cut(plain(title), LONG)); // Whatever wrote it may have used marks of its own.
      return `- ${link ? `[${words}](${address(link)})` : words}`;
    })
    .join("\n");

// What a day was, as its recap in the log has it.
const told = ({ theme, happened }) =>
  [`**${literal(theme)}**`, happened && literal(happened)].filter(Boolean).join("\n\n");

// Refresh the lists, the day's story (`day`) and yesterday's recap (`before`) while keeping HQ's words for the same day.
// When the title has no date, `saved` tells us which day it belongs to.
export function filled(text, facts, now, saved = now) {
  const day = theDay(now),
    was = pageDay(text, saved) === day ? split(text) : { lead: "", parts: [] };
  return joined({
    title: `Today, ${named(day)}`,
    verdict: verdictOf(facts.waits.length),
    lead: !was.lead || UNTIL_NOW.test(was.lead) ? UNWRITTEN : was.lead,
    parts: [
      ...was.parts.filter(({ name }) => !partOf(name)?.of),
      ...PARTS.filter(({ of }) => of).map((part) => ({
        name: part.name,
        body:
          part.of === "day"
            ? facts.day
              ? dayText(facts.day, { literal, address })
              : ""
            : Array.isArray(facts[part.of])
              ? listOf(facts[part.of])
              : facts[part.of]
                ? told(facts[part.of])
                : "",
      })),
    ],
  });
}

// ---- HQ's words

export class TooMuch extends Error {}
const ITEM = /^\s{0,3}(?:[-*+]|\d+[.)])\s+/;
// The lines a part shows: each item of a list and each paragraph, with what wrapped.
function linesOf(body) {
  const lines = [];
  let ended = true;
  for (const line of body.split("\n")) {
    if (!line.trim()) ended = true;
    else if (ended || ITEM.test(line)) {
      lines.push(line);
      ended = false;
    } else lines[lines.length - 1] += ` ${line.trim()}`;
  }
  // A picture stands with the words before it, so it's no line.
  return lines
    .map((line) => plain(imagesIn(line).reduce((left, [image]) => left.replace(image, ""), line.replace(ITEM, ""))))
    .filter(Boolean);
}
function checked(name, lines, most = Infinity) {
  if (lines.length > most) throw new TooMuch(`${name} has ${lines.length} lines and ${most} is the most`);
  const long = lines.find((line) => line.length > LONG);
  if (long) throw new TooMuch(`a line under ${name} has ${long.length} characters and ${LONG} is the most: ${long}`);
}
const LABEL = /^\W*tl;?dr\W*$/im;
const sumsUp = (lead) => linesOf(lead.replace(LABEL, ""));

// The page with the parts HQ `gave` in place of its own of the same names. A part with nothing under it goes, and the others stay.
export function withWords(text, gave) {
  const was = split(text),
    { lead, parts } = split(gave);
  if (!lead && !parts.length) throw new TooMuch("there are no words in it");
  if (!fencesIn(linesOfFile(gave)).whole) throw new TooMuch("a code block in it has no end");
  checked(TLDR, sumsUp(lead), SUMS_UP);
  for (const { name, body } of parts) {
    const part = partOf(name);
    if (part?.of) throw new TooMuch(`"${part.name}" fills itself in, so leave it out`);
    if (!part)
      throw new TooMuch(
        `Today has the parts ${PARTS.filter(({ of }) => !of)
          .map((one) => `"${one.name}"`)
          .join(", ")} and "${TLDR}", and "${name}" isn't one of them`,
      );
    const lines = linesOf(body);
    checked(part.name, lines, part.lines);
  }
  return withParts(text, parts, lead && `**${TLDR}**\n\n${lead.replace(LABEL, "").trim()}`);
}
// The page with the newest thing HQ said of the day on top, where that was said in the log alone (`activity headline`). The page's other lines stay.
export function withSays(text, says) {
  const { title, rest } = headlineOf(plain(says)),
    left = isWritten(text) ? items(split(text).lead.replace(LABEL, "").trim()).slice(1) : [],
    first = [`- **${title}.**`, rest].filter(Boolean).join(" "); // HQ's own words, as it would write them here.
  return withParts(
    text,
    [],
    [`**${TLDR}**`, [first, ...left].join(ITEM.test(left[0] ?? "- ") ? "\n" : "\n\n")].join("\n\n"),
  );
}
function withParts(text, parts, lead = "") {
  const was = split(text);
  return joined({
    title: was.title,
    verdict: /^\**verdict:.*$/im.exec(text)?.[0],
    lead: lead || was.lead,
    parts: [
      ...was.parts.filter(({ name }) => !parts.some((part) => sameName(name, part.name))),
      ...parts.map(({ name, body }) => ({ name: partOf(name).name, body })),
    ],
  });
}

// ---- what's written at night and read in the morning

const NIGHTLY = [AWAY, TIP],
  EVENING = 12 * HOUR;
const bodyIn = (text, name) => split(text).parts.find((part) => sameName(part.name, name))?.body ?? "";
// The writer sees the whole file. Match the lines Docs showed, without its hidden comments.
function unreadNight(was, news, now, opened) {
  if (!news || news >= dayFrom(now) || news < dayFrom(news) + EVENING) return false;
  if (!(opened?.at >= news && opened.at <= now)) return true;
  const body = withoutComments(linesOfFile(blankFront(was))).join("\n");
  return opened.is !== awayEdition(linesUnder(body, AWAY));
}
// HQ rewrites one list from 5pm through the following day, across the page change at 5am.
function evening(now) {
  const start = new Date(now);
  if (start.getHours() < 17) start.setDate(start.getDate() - 1);
  return start.setHours(17, 0, 0, 0);
}
// Only earlier nights survive a rewrite. An item repeated in tonight's list still belongs to its earlier night too.
function olderItems(body, when, older, since) {
  if (when >= since) return [];
  const all = items(body);
  if (older?.since !== since || !Array.isArray(older.indices)) return all;
  return older.indices.map((i) => all[i]).filter(Boolean);
}
// A round of news dates from its first unread night, even when HQ adds to it at noon.
export function wroteIn(text, was, now, saved = now, opened = null) {
  const had = frontIn(was)?.wrote ?? {},
    wrote = {};
  for (const name of NIGHTLY) {
    const body = bodyIn(text, name);
    if (!body) continue;
    const earlier = bodyIn(was, name),
      when = had[name] ?? saved,
      kept = body === earlier || (name === AWAY && earlier && unreadNight(was, when, now, opened));
    wrote[name] = kept ? when : now;
    if (name !== AWAY || !kept) continue;
    if (body === earlier) {
      if (had.older) wrote.older = had.older;
    } else {
      // Store positions, never another copy of the words in the file.
      const since = evening(now),
        old = olderItems(earlier, when, had.older, since);
      if (old.length) {
        const positions = new Map(items(body).map((item, i) => [item, i]));
        wrote.older = { since, indices: old.map((item) => positions.get(item)) };
      }
    }
  }
  return wrote;
}
// Keep whole items, including wrapped lines and code, when a later night has news of its own.
function items(body) {
  const lines = body.split("\n"),
    { inside } = fencesIn(lines),
    parts = [];
  for (const [i, line] of lines.entries()) {
    const paragraph = line.trim() && !lines[i - 1]?.trim() && !imagesIn(line).length;
    if (!i || (!inside.has(i) && (ITEM.test(line) || paragraph))) parts.push([]);
    parts.at(-1).push(line);
  }
  return parts.map((part) => part.join("\n").trim());
}
// The tip lasts one morning. Only the page itself can say the overnight news was read.
export function keepNight(page, was, { now, saved, opened = null, words = null }) {
  const began = dayFrom(now),
    given = words ? split(words).parts : [],
    cleared = (name) => given.some((part) => sameName(part.name, name) && !part.body),
    wrote = wroteIn(was, was, saved, saved),
    tip = wrote[TIP],
    news = wrote[AWAY],
    parts = [];
  if (tip >= began - EVENING && tip < began && !bodyIn(page, TIP) && !cleared(TIP))
    parts.push({ name: TIP, body: bodyIn(was, TIP) });
  if (unreadNight(was, news, now, opened) && !cleared(AWAY)) {
    const earlier = bodyIn(was, AWAY),
      latest = given.find((part) => sameName(part.name, AWAY))?.body;
    let body = earlier;
    if (latest) {
      const told = new Set(items(latest)),
        old = olderItems(earlier, news, wrote.older, evening(now));
      body = [latest, ...old.filter((item) => !told.has(item))].join("\n\n");
    }
    parts.push({ name: AWAY, body });
  }
  return parts.length ? withParts(page, parts) : page;
}
// What of them is the day in a few words, for the top of Activity: { now, next }, each one line, or null while nobody has written it.
export function sumOf(text) {
  const { lead } = split(text),
    [now] = isWritten(text) ? sumsUp(lead) : [],
    { goal, steps } = tomorrowIn(text),
    next = goal ?? steps[0]?.says;
  return now ? { now, ...(next && { next }) } : null;
}
// The same as a headline for the front page, with what stands under it: the rest of that line, or else the next one. Null while nobody has written it.
export function headOf(text) {
  if (!isWritten(text)) return null;
  const [first, second = ""] = sumsUp(split(text).lead);
  if (!first) return null;
  const { title, rest } = headlineOf(first);
  return { title, rest: rest || second };
}
export const isWritten = (text) => {
  const { lead } = split(text);
  return Boolean(lead) && lead !== UNWRITTEN && !UNTIL_NOW.test(lead);
};

// ---- the file

const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// One at a time reads the page and writes it, or what one had just written would be lost. The log
// (activity.mjs) takes turns the same way, and `what` is what's being written.
export function alone(lock, work, { waits = 3000, what = "Today" } = {}) {
  let letGo;
  for (const end = Date.now() + waits; !(letGo = hold(lock)); nap(20))
    if (Date.now() > end) throw new Error(`another program is still writing ${what}, or ${lock} can't be written`);
  try {
    return work();
  } finally {
    letGo();
  }
}

// ---- the days before

const ageOf = (file) => Date.now() - (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
const BACK_DAYS = 60,
  DATED = /^\d{4}-\d\d-\d\d(\.\d+)?\.md$/; // With a number it's one that another of the same day came after.
// The user's own settings of git, like colors, are no part of what this reads.
const git = (history, args, timeout = 20_000) =>
  execFileSync("git", [`--git-dir=${history}`, ...args], {
    encoding: "utf8",
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith("GIT_"))),
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
    },
    windowsHide: true,
    timeout,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
// Whether the history's newest version of the page is `text`.
export function isKept(history, text) {
  try {
    return git(history, ["show", `HEAD:${PAGE}`], 5000) === text;
  } catch {
    return false;
  }
}
// Keeps a copy of a day the history doesn't have, in the folder `copies`, beside one of other words that's there from before. A failure is the
// caller's, which then leaves the page alone.
export function keepDay(copies, day, text) {
  fs.mkdirSync(copies, { recursive: true });
  for (const name of fs.readdirSync(copies))
    if (DATED.test(name) && ageOf(path.join(copies, name)) > BACK_DAYS * 24 * HOUR)
      fs.rmSync(path.join(copies, name), { force: true });
  const file = path.join(copies, `${day}.md`),
    was = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : text;
  if (was !== text) fs.renameSync(file, path.join(copies, `${day}.${Date.now()}.md`));
  fs.writeFileSync(file, text);
}
// Each earlier day as { day, title } with its `commit` or `file`, the newest first.
export function daysKept(history, now, copies) {
  const days = allKept(history, copies);
  days.delete(theDay(now));
  return [...days]
    .map(([day, { commit, file }]) => ({ day, title: named(day), ...(file ? { file } : { commit }) }))
    .toSorted((a, b) => (a.day < b.day ? 1 : -1));
}
// The page `day` had when another day took its place, or "". A day comes back on a flight west, or when a clock is set right.
export function keptOf(history, day, copies) {
  const its = allKept(history, copies).get(day);
  return its ? textOf(history, its) : "";
}
function withRecap(text, recap) {
  // One that leads to a story in Activity is only its words, since a doc can't open that.
  const lights = (recap.highlights ?? []).map(({ says, link }) =>
    /[/\\]/.test(link) ? `- [${literal(says)}](${address(link)})` : `- ${literal(says)}`,
  );
  return joined({
    ...split(text),
    verdict: VERDICT.exec(text)?.[0],
    lead: [`**${TLDR}**`, told(recap), lights.join("\n")].filter(Boolean).join("\n\n"),
  });
}
const textOf = (history, { commit, file }) =>
  file ? fs.readFileSync(file, "utf8") : git(history, ["show", `${commit}:${PAGE}`]);
// Every day by its name, as { commit, at } or { file, at }: the last version its title was on, or its copy when that's newer.
function allKept(history, copies) {
  const days = new Map();
  for (const { day, ...its } of versions(history)) if (!days.has(day)) days.set(day, its);
  for (const name of namesIn(copies)) {
    const [, day] = /^(.{10})\.md$/.exec(name) ?? [],
      file = day && path.join(copies, name),
      at = day && fs.statSync(file).mtimeMs;
    if (day && !(days.get(day)?.at > at)) days.set(day, { file, at });
  }
  return days;
}
function namesIn(copies) {
  try {
    return fs.readdirSync(copies).filter((name) => DATED.test(name));
  } catch {
    return []; // None was ever needed, or they can't be read, and the history's days are still there.
  }
}
function versions(history) {
  if (!fs.existsSync(path.join(history, "HEAD"))) return [];
  let said;
  try {
    // Each version's commit, with the title it brought where that changed.
    const since = `--since=${BACK_DAYS} days ago`;
    said = git(history, ["log", since, "--format=%x00%H %ct", "-p", "-U0", "--no-ext-diff", "--", PAGE]);
  } catch {
    return []; // It has no version yet.
  }
  const all = [];
  let last = null; // The newest one whose title is still to come, since they go back in time.
  for (const one of said.split("\0").slice(1)) {
    const [, commit, when] = /^(\S+) (\d+)/.exec(one);
    if (/^deleted file mode/m.test(one)) {
      last = null; // It has no page in it.
      continue;
    }
    last ??= { commit, at: when * 1000 };
    const title = [...one.matchAll(/^\+# (.+)$/gm)]
      .map(([, title]) => title.trim())
      .find((t) => dateIn(t) || /^today\b/i.test(t));
    if (!title) continue;
    all.push({ day: dayOfTitle(title, when * 1000), ...last });
    last = null;
  }
  return all;
}
// The front page's own part of a day that's over: its links the whole way too, and its recap for a headline.
function frontOn(front, from, recap) {
  if (!front) return null;
  const whole = (link) => (/^\.\.?\//.test(link) ? path.posix.join(from, link) : link),
    all = JSON.parse(JSON.stringify(front), (name, value) =>
      ["src", "was", "light", "link"].includes(name) && typeof value === "string" ? whole(value) : value,
    );
  return { ...all, ...(recap && { says: { title: recap.theme, rest: recap.happened ?? "" } }) };
}
// What each page from `first` on kept for its front page, by its day, links the whole way too. The last one is often still the doc itself, which is at `page`.
export function frontsKept(history, copies, page, first) {
  const from = path.dirname(page).replaceAll("\\", "/"),
    fronts = new Map();
  for (const [day, its] of allKept(history, copies))
    if (day >= first) fronts.set(day, frontOn(frontIn(textOf(history, its)), from));
  const text = fs.existsSync(page) ? fs.readFileSync(page, "utf8") : "",
    day = text && pageDay(text, fs.statSync(page).mtimeMs);
  if (day >= first) fronts.set(day, frontOn(frontIn(text), from));
  return new Map([...fronts].filter(([, front]) => front));
}
// Writes one of those where Docs can open it, and says where. It isn't Today, so its title is the day's alone, and its links, which are from
// the page's own `folder`, say the whole way. Its `recap` stands where what HQ said of it as it went did, so a day is told in one way everywhere.
export function writeDay(history, { day, title, ...its }, into, folder, recap = null) {
  const was = textOf(history, its),
    file = path.join(into, `${day}.md`),
    from = folder.replaceAll("\\", "/"),
    front = frontOn(frontIn(was), from, recap),
    text = recap ? withRecap(was, recap) : withoutFront(was);
  fs.mkdirSync(into, { recursive: true });
  fs.writeFileSync(
    file,
    withFront(
      text
        .replace(/^# .*$/m, `# ${title}`)
        .replace(/\]\((\.\.?\/[^)\s]+)\)/g, (_, link) => `](${path.posix.join(from, link)})`),
      front,
    ),
  );
  return file;
}
