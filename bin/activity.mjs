#!/usr/bin/env node
// activity: the log of what agents shipped, decided, got wrong, and left to read.
//
//   activity                      today's entries, newest first
//   activity 2026-12-19           that day's
//   activity --json [day]         the same, one JSON object a line
//   activity find <words>...      finds a request, an answer, an entry of any day, or a doc by its title, headings and picks
//   activity <part> --help        how one of these is used
//   activity add <kind> "<title>" [--more "<text>"] [--link <url or file>]... [--by <name>] [--id <id>] [--at <when>] [--answers <json>]
//
// `--answers` is what was said to a session's questions, for programs: see activity.js. `add` prints the entry's id, and adding with that id again changes the entry: only what is named
// changes, and it moves to the top. `--at "2026-12-19 11:40pm"` says when it was, for one written down late or on the wrong day, and `--at same`
// leaves an entry's time as it is. Text given to a session's own entry takes its report's place. `--more -` reads the text from stdin, which spares it the
// shell's quoting. Git Bash rewrites text that starts with a /, like a slash command, into a path, so
// such a title is refused: put a word before it.
//
//   activity times [day]          how long that day's shipped things took, where the time went, and what one cost
//
//   activity idea                 lists open and skipped offers. Give it a title and a reason to offer one on Home.
//   activity ask order            shows what can start, in the order HQ starts them: Do next first, then the oldest. Home has the newest on top.
//   activity answer <20c | 170>... [--note "<their words>"] [--doc <path>]
//                                 marks a question answered that the person answered in chat in words no
//                                 program can match to it. With a note and no letter it's sent back.
//
//   activity ask "<what they asked for>" [<where it stands> ["<why, or what came of it>"]] [--said "<their words>"] [--link <url or file>]... [--by <name>]
//   activity ask <its number> [the same] [--words "<better words>"]
//                                 keeps the list of what the person asked for, which Home shows. `--said` is what they said, word for
//                                 word, which an unfolded row has. `--said -` reads it from stdin, as `--more -` does. It stands at next,
//                                 working, needs-you, live, done, answered or not-doing, and dropped takes it off.
//                                 needs-you, answered and not-doing say why or what. It prints the ask's number, and
//                                 later calls change it by that: only what's named changes, and `--link`, as many as
//                                 you like, takes the place of the ones before. A picture alone takes only the place of
//                                 pictures, and `--link none` takes all off. `--replaces <number>` takes an older
//                                 ask off, for one that overtakes it. `--again <number>` says this is a finished one back, since it wasn't
//                                 right after all, and `--again none` takes that back. `--on <part>` puts a dot only where I can see
//                                 or try something new in Herdr once live. `--on none` clears it. `--project <repo>` says which project
//                                 it's for, or `--project everyday` that it's for none: any lane's name will do. A session's own request has
//                                 its repo by itself, and one with none said has its session's. A session's own ask is by that session, and
//                                 HQ says whose with `--by`. `--at <when>` dates a new request or a change of status.
//                                 A new one near an earlier one by its words also names up to three of those and where they stand,
//                                 on stderr, and joins nothing (closest, in activity-find.mjs).
//                                 `ask` and `ask list` list them in the order asked.
//                                 One that needs them takes something to press on Home: a `--link`, a `--by` to go to, or
//                                 `--copy "<words>"` for what they have to paste. `--question <number>` says which question it waits on, as
//                                 many as you like, and their answers settle it. They can let one go there, which `back` takes back.
//                                 `--step "<words>"`, as many as eight, lists what to do in order, naming each menu and field. Once
//                                 they press "I've done it" it's `working --did`, and the session it's from is told to check it: `live`
//                                 if it's right, or `needs-you "<what's missing>"`, which keeps its words, page and steps. What they typed
//                                 along with that press, or with "Not needed", is `--note`, which only Herdr writes, and so are `--press`, its id,
//                                 and `--seen`, when the request had last changed as they pressed: one that has changed since stays as it is.
//
//   activity lane <project> <lane>
//                                 puts a project in Setup, Projects, Work or Everyday, for this computer: the pages show one lane or all.
//                                 With nothing after `lane` it lists them. herdr-app/shared/lanes.js says how a thing finds its lane.
//
//   activity summary "<what's different now>" [--next "<what's coming>"] [--you "<what needs them>"] [--day YYYY-MM-DD]
//                                 the day in a few words, on top of it in Activity. The last one of a day stands. A day past
//                                 shows only what's different, and a day with little on it shows none.
//   activity summary --theme "<what the day was about>" [--happened "<two or three sentences>"] [--highlight "<a few words> => <link>"]... [--day YYYY-MM-DD]
//                                 the day's recap, which the retro writes once it's over. It takes the place of the few words above, in the week
//                                 and the month too, and both can go in one command. A day with no --day is the retro's, from 5am. Three to five
//                                 highlights, the best first, or none on a quiet day, and each leads to a request's number, an entry's id or its
//                                 commit, a doc, or a web address the log has.
//
//   activity today                fills in what's known of the day in the doc called Today, ~/docs/today/plan.md, and says where it is. Each new
//                                 line of the log does that too. A line gets on only as a whole sentence written for it, by `activity ask <number>
//                                 live "<words>"` or `activity add shipped "<words>"`, and what has none is counted and stays in the log.
//   activity today --pulls        the same, once GitHub said how the day's pull requests and reviews stand, where that's five minutes ago
//   activity today -              puts words of yours in it, from stdin, as the doc has them: a TL;DR of at most four lines, and what's
//                                 worth saying under "## Better now", "## When you have a few minutes", "## For you",
//                                 "## What I'd do tomorrow", with its goal, and "## While you were away", which
//                                 leads the page until it's read: each line with a picture of its own or
//                                 the one that fits it in the doc it links. Both of the last two are still there the next morning when
//                                 they're written at night. A part you leave out stays, and one with nothing under it goes.
//                                 The first line of each also is the day's summary above, so that one needs no telling.
//   activity today --behind       what happened since HQ last summed the day up, once that's enough to say it anew, and what went live that the
//                                 page leaves out, since no words of it make sense alone. It exits 1 with nothing to say
//   activity today --days         the earlier days there are, newest first, as JSON
//   activity today --day 2026-12-19
//                                 that day as it was last, in a file it says the path of
//
//   activity recap [week | last-week | month (the last 30 days) | last-month | 2026-11 | 2026-12-22 [2026-12-28]]
//                                 any days as plain text to paste: what changed most, then what went live, was decided and is still open, by
//                                 project. A week is the seven days up to today. --all has every line of a long list, --page writes
//                                 the page Docs shows of it and says where, and --open shows that in Herdr
//
// `find` takes the words in any order, in another form or with a slip, and prints the best match first, one line each: what it
// is with its number or id, the day, its title, how it ended and its link. It reads only. Like grep, it exits 1 with nothing
// found and 2 when it couldn't look. activity-find.mjs has what it goes through and how it ranks it.
//
// Five more are run by programs, and write nothing they aren't sure of:
//   activity ended <name> <live|unsure> --close <file> [--since <when it began, in ms>]
//                                 a session was closed and its work was live, or it made no commit and nothing says
//                                 whether it was done or handed on, which only lists its asks. Else each ask by that
//                                 session that still said working stands there now, with the first sentence of its
//                                 closing message, and so does one that said next where it's all a session of that
//                                 name ever had. One changed since that message was saved is about newer work, so
//                                 it stays, and so does one from before the session began, or that waits for a day.
//                                 It says what it marked, what it left and why, and which of those to settle, and when the
//                                 day's few words are missing or behind.
//   activity said                 a message the person typed, as a Claude Code hook gets it on stdin. What
//                                 it answers of the questions open now (chat-answers.js) is written down.
//   activity close                the end of a turn, as a Claude Code hook gets it on stdin. A closing
//                                 message counts when it has the `Checks:` line every finished task ends with.
//   activity pushed <passed|failed> --branch <name> [--commit <sha>] [--since <seconds>] [--link <url>]
//                                 what CI said of a commit, from push-watch. Only a repo's main branch counts.
//                                 With --by <name> someone else saw it, so no session is named. Then --at <ms> says
//                                 when, and --title what it's called, since the commit may not be fetched here.
//   activity merged <url> --branch <name> --title "<title>" [--more "<text>"] [--at <ms>] [--by <name>]
//                                 a pull request that went in, from the sidebar's Pipeline, once for each.
//
// The log is a file a day in ~/.local/state/activity, on this computer only, but for the private copy docs-backup makes where it is on. Its format, its kinds
// and how long it is kept are in herdr-app/shared/activity.js.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  ACTIVITY_DIR,
  ASK_LINKS_MOST,
  ASK_OPEN,
  ASK_STANDS,
  KEEP_DAYS,
  KINDS,
  LEAVE_OUT,
  REPORTS,
  SAME_WORK_MS,
  answersOf,
  askLine,
  askNumber,
  asksOf,
  begunIn,
  orderOf,
  heardIn,
  uncarded,
  isForRun,
  mayWaitFor,
  unanswered,
  waitsFor,
  dayFile,
  dayIn,
  dayOf,
  answersIn,
  entriesIn,
  entriesOf,
  firstDay,
  kindOf,
  linesIn,
  oneLine,
  activityTitle,
  isOnlyMarks,
  startOf,
  summariesOf,
  weighed,
} from "../herdr-app/shared/activity.js";
import {
  EVERYDAY,
  LANES,
  LANES_FILE,
  laneIn,
  laneNamed,
  lanesFile,
  lanesFrom,
  linkedIn,
  movedTo,
} from "../herdr-app/shared/lanes.js";
import { clock, count, duration } from "../herdr-app/shared/format.js";
import { middle, usualOf } from "../herdr-app/shared/ship-times.js";
import { alike, sameChoice, sameQuestion } from "../herdr-app/shared/answer-text.js";
import { ideasOf } from "../herdr-app/shared/ideas.js";
import { requestRuns } from "../herdr-app/shared/request-owners.js";
import { answersTyped, isTyped } from "../herdr-app/shared/chat-answers.js";
import { decision, named as optionWords, recorded } from "../herdr-app/shared/decision.js";
import { questionsOn } from "../herdr-app/mods/tc-side/asks.js";
import { PARTS } from "../herdr-app/shared/changed-parts.js";
import { bare, ownTitle } from "../herdr-app/shared/titles.js";
import { sentences } from "../herdr-app/shared/gist.js";
import { shippedIn } from "../herdr-app/shared/shipped.js";
import {
  askSays,
  behindSays,
  builtIn,
  dayTold,
  entrySays,
  knownIn,
  rewordWith,
  staysHere,
} from "../herdr-app/shared/day-told.js";
import { RANGES, rangeAsked } from "../herdr-app/shared/range-days.js";
import { rangeText } from "../herdr-app/shared/range-text.js";
import { MOST as RECAP_MOST } from "../herdr-app/shared/recap.js";
import { hoursTold } from "../herdr-app/shared/day-hours.js";
import { tookIn } from "../herdr-app/shared/plan-order.js";
import { jobRows } from "./model-jobs.mjs";
import { aheadOf, comingOf, scheduleIn, workOf } from "../herdr-app/shared/schedule.js";
import { headlineDue, headlineOf, holds, storiesOf, storiesWith, wordsOn } from "../herdr-app/shared/stories.js";
import {
  AWAY,
  OPENED_AWAY,
  STARTS,
  TLDR,
  awayIn,
  frontIn,
  sleptIn,
  withFront,
} from "../herdr-app/shared/today-front.js";
import { STORY_MAX, cut, plain, summaryIn, uncoded } from "../herdr-app/mods/tc-side/summary.mjs";
import { FIND_KINDS, asFound, closest, find, inDocs, inLog, isKind, lineOf } from "./activity-find.mjs";
import { replaceFile } from "./replace-file.mjs";
import {
  PAGE,
  TooMuch,
  alone,
  keepNight,
  dayFrom,
  midnightOf,
  daysKept,
  filled,
  headOf,
  isKept,
  keepDay,
  keptOf,
  pageDay,
  sumOf,
  theDay,
  withSays,
  withWords,
  writeDay,
  wroteIn,
} from "./today.mjs";
import { rangeOf, writeRange } from "./range.mjs";
import { FRESH_MS, pullsToday } from "./pulls-today.mjs";
import { awayOf, beforeFrom, betterOf, frontOf, linkOf, pictureOf } from "./today-front.mjs";
import { UNITS_PER_DOLLAR, report as spent } from "./token-spend.mjs";
import { firstTyped, landingIn, sameWords, titleIn, transcriptTail, typedByPerson } from "./transcript.mjs";

// Windows looks for a program in the folder it starts in before PATH, and that can be a cloned repo with a gh.exe of its own.
process.env.NoDefaultCurrentDirectoryInExePath = "1";
process.umask(0o077); // Another account on a Mac or Linux has no business in what this writes.

// A title is one plain sentence that a sidebar shows in two lines. The longest on 12/19, picked by
// hand, had 66 characters, so twice that is already a story and belongs in --more.
const TITLE_MAX = 140;

// How many `find` prints, about what one look takes in.
const MOST = 12;

let isNew = false; // Whether this command added to the log what Today is made from.
export const logDir = () => path.join(os.homedir(), ACTIVITY_DIR);

// Adds one line. The system puts a whole append at the file's end, so writers never mix: twelve at
// once kept every line on Windows, and the test repeats that on each platform CI has.
export function append(line, now = Date.now(), dir = logDir(), { day = dayOf(now), before = [] } = {}) {
  const retention = Math.min(now, Date.now());
  const file = path.join(dir, dayFile(day));
  fs.mkdirSync(path.join(dir, REPORTS), { recursive: true });
  // The day's first line is a good moment to let the oldest day go. What was asked for and is still open comes along,
  // since Home reads only the last days, and an ask nobody has touched in a while is the one that's forgotten.
  if (!fs.existsSync(file)) {
    // What they've answered goes along as that, since the answer is in a day that's read no more after a while.
    const lines = linesIn(dayTexts(dir)),
      open = heardIn(asksOf(lines), answersOf(lines), needingDocs()).filter(isOpen);
    const keep = open.map(askLine);
    // Keep a skip when its day ages out. The new copy carries no press or notification.
    for (const one of ideasOf(lines, []).skipped)
      if (dayOf(one.at) < firstDay(retention))
        keep.push({
          id: one.id,
          at: new Date(now).toISOString(),
          title: one.title,
          more: one.more,
          changed: one.changed,
          idea: "skipped",
          kept: true,
        });
    if (keep.length) fs.appendFileSync(file, `\n${keep.map((one) => JSON.stringify(one)).join("\n")}\n`);
    prune(dir, retention);
  }
  // On a line of its own even after one that a full disk cut off.
  fs.appendFileSync(
    file,
    `\n${[...before, { ...line, at: new Date(now).toISOString() }].map((one) => JSON.stringify(one)).join("\n")}\n`,
  );
  if (!line.idea && !staysHere(line)) isNew = true;
}

function prune(dir, now) {
  const first = firstDay(now);
  for (const [folder, type] of [
    [dir, ".jsonl"],
    [path.join(dir, REPORTS), ".md"],
  ]) {
    for (const name of fs.readdirSync(folder)) {
      const day = name.endsWith(type) ? dayIn(name) : null;
      // Another writer may have just deleted it, or have it open.
      if (day && day < first)
        try {
          fs.unlinkSync(path.join(folder, name));
        } catch {}
    }
  }
}

// What `read` gives, or `none` when there is no such file or folder.
function ifThere(read, none) {
  try {
    return read();
  } catch (err) {
    if (err.code === "ENOENT") return none;
    throw err;
  }
}

// The files of the days kept, the oldest first.
const dayFiles = (dir) =>
  ifThere(() => fs.readdirSync(dir, { withFileTypes: true }), [])
    .filter((file) => file.isFile() && file.name.endsWith(".jsonl") && dayIn(file.name))
    .map((file) => file.name)
    .sort();
// The text of each, of which one can go while this reads, when a new day begins.
const dayTexts = (dir) => dayFiles(dir).map((name) => ifThere(() => fs.readFileSync(path.join(dir, name), "utf8"), ""));
// What the sidebar sees later, like a merge while Herdr was closed, still counts, back to the day the
// log began: filling in the days before it would be a pile of old news.
const tooOld = (at, dir) => dayOf(at) < (dayIn(dayFiles(dir)[0] ?? "") ?? dayOf(Date.now()));
// Every entry kept, the newest first.
export const allEntries = (dir = logDir()) => entriesIn(dayTexts(dir));
export const entriesOn = (day, dir) => allEntries(dir).filter((entry) => dayOf(entry.at) === day);

export const newId = (now = Date.now()) => `${now.toString(36)}-${randomBytes(3).toString("hex")}`;

// Who is writing: in Herdr the session's name there, as its lists say it. Elsewhere only a hook knows
// its session, by its title.
const nameOf = (me) =>
  (me && (me.name || me.labels?.["tc.agent"] || ownTitle(me.title, { key: me.status?.app }, me.address))) || "";
const whoami = () => nameOf(myTerminal());
function myTerminal() {
  const terminal = process.env.HC_TERMINAL_ID;
  return terminal ? hcSays("get", terminal) : null;
}
// What Herdr's own command answers, or null where it can't.
function hcSays(...args) {
  try {
    return JSON.parse(
      execFileSync("hc", [...args, "--json"], {
        encoding: "utf8",
        timeout: 5000,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {
    return null;
  }
}

// How each part is used, by its first word, and "" for a day's entries.
const USES = {
  "": `activity [--json] [YYYY-MM-DD]`,
  find: `activity find <words>... [--kind <${FIND_KINDS.join("|")}>] [--since YYYY-MM-DD] [--most <n>] [--full] [--json] [--open]`,
  times: `activity times [YYYY-MM-DD]`,
  add: `activity add <${KINDS.map((kind) => kind.id).join("|")}> "<title>" [--more "<text>"] [--link <url or file>]... [--by <name>] [--id <id>] [--at <"YYYY-MM-DD 11:40pm" | same>]`,
  answer: `activity answer <20c | 170>... [--note "<their words>"] [--doc <path>]`,
  idea: `activity idea ["<offer>" "<why now>" [--changed "<what changed>"] | start <id> | skip <id>]`,
  ask: `activity ask ["<what they asked for>" | <number>] [${ASK_STANDS.join("|")}] ["<why, or what came of it>"] [--link <url or file | none>]... [--by <name>] [--said <"their words" | ->] [--words "<better words>"] [--replaces <number>] [--again <number>] [--on <part>] [--project <repo or lane>] [--copy "<words to paste>"] [--step "<what to do>"]... [--question <its number>]...
       activity ask <number> back
       activity ask order [<number> first|reset]`,
  lane: `activity lane [<project> <${LANES.map(({ name }) => name.toLowerCase()).join("|")}>]`,
  summary: `activity summary "<what's different now>" [--next "<what's coming>"] [--you "<what needs them>"] [--day YYYY-MM-DD]
       activity summary --theme "<what the day was about>" [--happened "<two or three sentences>"] [--highlight "<a few words> => <link>"]... [--day YYYY-MM-DD]`,
  today: `activity today [- | --pulls | --behind | --days | --day YYYY-MM-DD]`,
  recap: `activity recap [${RANGES.map(({ id }) => id).join(" | ")} | YYYY-MM | YYYY-MM-DD [YYYY-MM-DD]] [--all | --page | --open]`,
};
const USAGE = `usage: ${Object.values(USES).join("\n       ")}`;
// Those that programs run, which only their own --help names.
const PROGRAMS = {
  ended: `activity ended <name> <live|unsure> --close <file> [--since <when it began, in ms>]`,
  said: `activity said    (a message the person typed, as a hook's JSON on stdin)`,
  close: `activity close    (the end of a turn, as a hook's JSON on stdin)`,
  pushed: `activity pushed <passed|failed> --branch <name> [--commit <sha>] [--since <seconds>] [--at <ms>] [--by <name>] [--title "<title>"] [--link <url>]...`,
  merged: `activity merged <url> --branch <name> --title "<title>" [--more "<text>"] [--at <ms>] [--by <name>]`,
};
// What a line of usage doesn't say by itself.
const HELP = {
  "": `Lists a day's entries, today's with no day, the newest first.
The rest of what this does, each with a --help of its own:
       ${Object.values(USES).slice(1).join("\n       ")}`,
  find: `Searches every day kept, what they asked for, what they answered, and the docs' titles, headings and picks.
Any order, another form of a word or a slip in it is fine. The best match is first:
       <kind> <number or id> | <day> | <title> | <how it ended> | <link>
--full has all of each, --most says how many (${MOST} without it), and --kind decided has their answers too.
--open shows the best one in Herdr, which moves what they look at, so only when they ask to see it.
It exits 1 with nothing found and 2 when it couldn't look.`,
  today: `Writes the doc called Today again, with all the log knows of the day: what waits, what runs, and by what it was about
everything that went live, was built, decided, answered, looked into or went wrong, with pictures. --pulls asks GitHub for the
day's pull requests and reviews first. --behind says what's new since your own words, and exits 1 while they still hold.
With - it takes HQ's words first: a **TL;DR** list, "## Better now", "## When you have a few minutes",
"## What I'd do tomorrow" (Goal: then up to three steps like "1. Request 7: Check totals after review."),
"## While you were away" and "## For you" (one tip). No part has a most, only the list, which has four lines.
The list's first sentence is the page's headline, or while it's unread the first line of what happened while you were
away. A headline is a statement of 84 letters at most. The first thing worth trying gets an Open button where it has a
link, and a line of "While you were away" shows its own picture, or the one that fits it in the doc it links to. What's written
of those last two at night is there the next morning too. --days lists the days before, and --day writes one to be read and says where.`,
  recap: `Tells any days the log still has (it keeps ${KEEP_DAYS}) as plain text that can go into a report as it is: what changed most, then what went
live, what was decided and what's still open, by project. With no days it's the last seven. A list of more than ${RECAP_MOST} says how
many more there are, and --all has every line.
--page writes the same as a page with pictures and says where it is. --open shows that page in Herdr, which moves what they
look at, so only when they ask to see it.`,
};
const helpOn = (part) => [`usage: ${USES[part] ?? PROGRAMS[part]}`, HELP[part]].filter(Boolean).join("\n");
// Whether the words ask how it's used. Past a "--" they're only words.
const asksHow = (argv) =>
  argv.slice(0, argv.includes("--") ? argv.indexOf("--") : undefined).some((one) => one === "--help" || one === "-h");

class Misuse extends Error {}

// A web address as it is, and a file by its full path, since whoever opens it is in another folder.
function linkFrom(value, whose = "--link") {
  if (/^https?:\/\//i.test(value)) return value;
  const [, named, part = ""] = (!fs.existsSync(value) && /^(.+\.md)(#[^\\/]+)$/i.exec(value)) || [null, value], // A doc's link can go to a part of it.
    file = path.resolve(named.replace(/^~(?=[\\/])/, os.homedir()));
  if (!fs.existsSync(file)) throw new Misuse(`${whose} ${value} is neither a web address nor a file that exists`);
  return file.replaceAll("\\", "/") + part;
}

// Text as it was typed. Git Bash makes a path of what starts with a /, which can't be undone here.
function typed(value, what) {
  if (process.env.MSYSTEM && /^[A-Z]:\//.test(value))
    throw new Misuse(
      `${what} starts with a path, "${value.slice(0, 40)}", which Git Bash makes of text that starts with a /: put a word before it`,
    );
  return value;
}

// A time as whoever corrects the log says it, like "2026-12-25 11:40pm", by this computer's clock.
function timeFrom(value, now = Date.now()) {
  const [, day, hour, minute, half] = /^(\d{4}-\d\d-\d\d)[ T](\d{1,2}):(\d\d) ?([ap]m)?$/i.exec(value.trim()) ?? [],
    of12 = half && hour >= 1 && hour <= 12 ? (hour % 12) + (/^p/i.test(half) ? 12 : 0) : half ? 24 : Number(hour),
    at = day
      ? of12 < 24 && minute < 60
        ? new Date(`${dayAsked([day])}T00:00`).setHours(of12, minute)
        : NaN
      : /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:?\d\d)$/.test(value)
        ? Date.parse(value)
        : NaN;
  if (Number.isNaN(at)) throw new Misuse(`--at takes a time like "2026-12-19 11:40pm", not "${value}"`);
  if (at > now) throw new Misuse(`--at ${value} is still to come`);
  if (tooOld(at, logDir())) throw new Misuse(`--at ${value} is from before the log`);
  return at;
}

function add(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      more: { type: "string" },
      link: { type: "string", multiple: true },
      by: { type: "string" },
      id: { type: "string" },
      at: { type: "string" },
      answers: { type: "string" },
    },
  });
  const [kind, words, ...rest] = positionals,
    title = activityTitle(typed(words, "the title"));
  if (!kindOf(kind))
    throw new Misuse(
      `${kind === undefined ? "a kind is missing" : `"${kind}" isn't a kind`}, use ${KINDS.map((k) => k.id).join(", ")}`,
    );
  if (!title) throw new Misuse("a title is missing");
  if (rest.length) throw new Misuse(`one title, in quotes, not also "${rest[0]}"`);
  if (title.length > TITLE_MAX)
    throw new Misuse(
      `the title has ${title.length} characters and ${TITLE_MAX} is the most: say it in one sentence and put the rest in --more`,
    );
  const more = values.more === "-" ? fs.readFileSync(0, "utf8") : typed(values.more, "--more"),
    links = values.link?.map((one) => linkFrom(one));
  if (more?.trim() === "") throw new Misuse("--more is empty");
  let answers;
  try {
    answers = values.answers && JSON.parse(values.answers);
  } catch {
    throw new Misuse("--answers isn't JSON");
  }
  // Changing an entry doesn't change whose it is.
  const id = oneLine(values.id) || newId(),
    was = values.id && allEntries().find((entry) => entry.id === id),
    by = values.by ?? (was ? "" : whoami());
  if (values.at === "same" && !was) throw new Misuse("--at same is for a change, so it takes the --id of an entry");
  const when = values.at === "same" ? was.at : values.at && timeFrom(values.at);
  if (kind === "decided" && !answers && !values.id) answers = answersNamed(title);
  // `over` is for words written over a session's own.
  // One from another day goes in that day's file, for whoever reads only that one. A change comes after what it changes.
  const day = when && !was && fs.existsSync(path.join(logDir(), dayFile(dayOf(when)))) ? dayOf(when) : undefined;
  const said = {
    id,
    kind,
    title,
    ...(more && { more, ...(values.id && { over: true }) }),
    ...(by && { by }),
    ...(links && { links }),
    ...(when && { when: new Date(when).toISOString() }),
    ...(answers?.length && { answers }),
  };
  append(said, Date.now(), logDir(), { day });
  console.log(id);
  if (kind === "shipped" && !entrySays({ title, written: { title, more: more ?? "" } }).isSaid) leftOut(id);
}
// Said to whoever wrote it, while they still know what it was about: later nobody can make a sentence of a scrap.
const leftOut = (id) =>
  console.error(
    `activity: Today leaves that out, since it makes no sense by itself. Say what's different now in one whole sentence: ${rewordWith(id)}`,
  );

// What the person asked for. The same words asked twice are one ask. A change writes only what it names (asksOf).
const COPY_MAX = 4000,
  SAID_MAX = 4000,
  STEPS_MOST = 8,
  STEP_MAX = 160;
const SAYS_WHY = ["needs-you", "answered", "not-doing"];
const PICTURE = /\.(?:png|jpe?g|gif|webp|svg|mp4|m4v|mov|webm|mkv)$/i; // What a button calls one (request-pictures.js).
function idea(args, now = Date.now()) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { changed: { type: "string" }, press: { type: "string" } },
  });
  const lines = linesIn(dayTexts(logDir())),
    asks = asksOf(lines),
    { open, skipped } = ideasOf(lines, asks),
    [title, more] = positionals.map(oneLine),
    changed = oneLine(values.changed);
  if (!args.length) {
    for (const one of [...open, ...skipped])
      console.log([`${one.idea} ${one.id}  ${one.title}`, one.more, one.changed].filter(Boolean).join(" | "));
    return;
  }
  if (!title || !more || positionals.length !== 2) throw new Misuse(USES.idea);
  if (title === "skip" || title === "start") {
    const press = values.press,
      saved = press && lines.find((one) => one.press === press);
    if (saved) return console.log(askNumber(saved.id) || saved.id);
    const offer = open.find((one) => one.id === more);
    if (!offer) throw new Error("That idea is no longer open.");
    if (title === "skip") {
      append({ ...offer, idea: "skipped", press }, now);
      return console.log(offer.id);
    }
    const why = [offer.more, offer.changed].filter(Boolean).join(" · ");
    return console.log(
      newAsk(
        {
          ask: "next",
          asked: new Date(now).toISOString(),
          title: offer.title,
          said: `${offer.title} · ${why}`,
          reason: why,
          more: why,
          offer: offer.id,
          press,
        },
        now,
      ),
    );
  }
  if ([title, more, changed].some((s) => s.length > TITLE_MAX))
    throw new Misuse(`Keep each part within ${TITLE_MAX} characters.`);
  const same = (one) => alike(one.title) === alike(title);
  if (asks.some((one) => isOpen(one) && same(one))) throw new Misuse("That's already an open request.");
  if (open.some(same)) throw new Misuse("That idea is already on Home.");
  if (skipped.some((one) => same(one) && (!changed || alike(changed) === alike(one.changed ?? ""))))
    throw new Misuse("That idea was skipped. Say what's different with --changed.");
  const id = `idea-${randomBytes(8).toString("hex")}`;
  append({ id, idea: "open", title, more, changed: changed || undefined }, now);
  console.log(id);
}

// As on Home, an open worker can have a request before its first progress note.
function waitingForWork(lines, now) {
  const asks = asksOf(lines),
    answers = answersOf(lines),
    runs = asks.some((one) => one.stands === "next" && one.by)
      ? requestRuns(asks, hcSays("ls")?.terminals ?? [], sharedNote("tc.projects"), sharedNote("tc.home.work"), now)
      : new Map();
  return orderOf(begunIn(asks, runs, answers, now), answers, now);
}

const requestTitle = (one) => (one.offer ? `${one.title} (Started from Ideas)` : one.title);

const withRequests = (act) => alone(stateDir("requests.turn"), act, { what: "requests" });
function askOrder(args, now = Date.now()) {
  const { positionals, values } = parseArgs({
    args: args.slice(1),
    allowPositionals: true,
    options: { press: { type: "string" }, seen: { type: "string" } },
  });
  const lines = linesIn(dayTexts(logDir())),
    order = waitingForWork(lines, now),
    [number, move] = positionals,
    { press, seen } = values;
  if (args.length === 1) {
    for (const one of order)
      console.log(
        [`${one.number}  ${one.title}${one.by ? ` (${one.by})` : ""}`, one.offer && "Started from Ideas", one.more]
          .filter(Boolean)
          .join(" | "),
      );
    return;
  }
  if (positionals.length !== 2 || !["first", "reset"].includes(move)) throw new Misuse(USES.ask);
  if (press && lines.some((line) => line.press === press)) return;
  const one = order.find((ask) => String(ask.number) === number);
  if (!one || (seen && Number(seen) !== one.at)) throw new Error("That request is no longer waiting as it was.");
  const position = move === "reset" ? "reset" : Math.min(-now, (order[0]?.position ?? 0) - 1);
  appendAsk({ id: one.id, forAsk: one.asked, position, press, offer: one.offer }, now);
}
function ask(args) {
  if (args[0] === "order") {
    if (args.length === 1) return askOrder(args);
    return withRequests(() => askOrder(args));
  }
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      link: { type: "string", multiple: true },
      by: { type: "string" },
      words: { type: "string" },
      said: { type: "string" },
      replaces: { type: "string" },
      on: { type: "string" },
      project: { type: "string" },
      again: { type: "string" },
      copy: { type: "string" },
      step: { type: "string", multiple: true },
      did: { type: "boolean" },
      question: { type: "string", multiple: true },
      at: { type: "string" },
      own: { type: "boolean" },
      note: { type: "string" },
      press: { type: "string" },
      seen: { type: "string" },
    },
  });
  // Looking up the session and its Git folder can take longer than another writer can wait.
  // Only the log needs to be read again under the lock, including a match by title.
  const [title, state] = positionals,
    listing = title === undefined || (title === "list" && !state),
    mine = !listing && !/^\d+$/.test(title) && values.by === undefined,
    terminal = mine ? myTerminal() : null,
    folder =
      mine && values.project === undefined && terminal?.labels?.["tc.agent"] !== "hq" ? repoAt(process.cwd()) : "";
  // The pipe can wait indefinitely. Let other sessions save until all the words are here.
  const input = values.said === "-" ? fs.readFileSync(0, "utf8") : undefined;
  const act = () => recordAsk(positionals, values, terminal, folder, Date.now(), input);
  return listing ? act() : withRequests(act);
}
function recordAsk(positionals, values, terminal, folder, now, input) {
  // Herdr saves a press again when it never heard how that ended, and the first can have got here.
  const pressed = values.press && linesIn(dayTexts(logDir())).find(({ press }) => press === values.press);
  if (pressed) return console.log(askNumber(pressed.id));
  const [what, stands, more, ...rest] = positionals,
    asks = asksNow();
  if (what === undefined || (what === "list" && !stands)) {
    if (Object.keys(values).length) throw new Misuse("which ask? its number, or what they asked for in quotes");
    if (!asks.length) console.log("Nothing asked is kept.");
    // As Home has it: one they've answered is with its session again, though nobody has marked it.
    const listed = heardIn(asks, answersOf(linesIn(dayTexts(logDir()))), needingDocs());
    for (const one of listed.sort((a, b) => a.asked - b.asked))
      console.log(
        `${String(one.number).padStart(4)}  ${one.stands.padEnd(9)}  ${[`${one.title}${one.by ? ` (${one.by})` : ""}`, one.offer && "Started from Ideas", one.project && `in ${one.project}`, one.more, one.note && `they wrote: ${oneLine(one.note.words)}`, ...one.links].filter(Boolean).join(" | ")}`,
      );
    const gone = letGo().filter(({ at }) => dayOf(at) === dayOf(now));
    if (gone.length) console.log("They let these go on Home today, so leave them:");
    for (const one of gone) console.log(`${String(one.number).padStart(4)}  ${requestTitle(one)}`);
    return;
  }
  const leaveIt = ({ number }) => {
    throw new Misuse(
      `they let ask ${number} go on Home, so leave it, or bring it back with \`activity ask ${number} back\``,
    );
  };
  const byNumber = (value) => {
    const one = asks.find((ask) => String(ask.number) === value),
      gone = !one && letGo().find((ask) => String(ask.number) === value);
    if (gone) leaveIt(gone);
    if (!one) throw new Misuse(`no ask is number ${value}: \`activity ask\` lists them`);
    return one;
  };
  if (stands === "back") {
    const one = asksOf(linesIn(dayTexts(logDir())), true).find((ask) => String(ask.number) === what);
    if (!one?.before) throw new Misuse(`ask ${what} is as it was: \`back\` takes back what they did to one on Home`);
    appendAsk({ id: one.id, asked: new Date(one.asked).toISOString(), back: true }, now, null, [one.before]);
    console.log(one.number);
    return;
  }
  const numbered = /^\d+$/.test(what),
    words = numbered ? values.words : what,
    title = oneLine(typed(words, "what they asked for"));
  if (!numbered && values.words !== undefined)
    throw new Misuse("--words changes an ask, so it takes the number: `activity ask` lists them");
  if (words !== undefined && !title) throw new Misuse("what they asked for is empty");
  if (title.length > TITLE_MAX)
    throw new Misuse(
      `what they asked for has ${title.length} characters and ${TITLE_MAX} is the most: say it in one sentence`,
    );
  if (stands !== undefined && !ASK_STANDS.includes(stands))
    throw new Misuse(`"${stands}" isn't where an ask can stand, use ${ASK_STANDS.join(", ")}`);
  if (values.on !== undefined && values.on !== "none" && !Object.hasOwn(PARTS, values.on))
    throw new Misuse(
      `"${values.on}" isn't a part that can have a dot. Leave --on out when none of these is what changed: ${Object.entries(
        PARTS,
      )
        .map(([id, says]) => `${id} (${says})`)
        .join(", ")}`,
    );
  if (rest.length) throw new Misuse(`what came of it goes in one pair of quotes, not also "${rest[0]}"`);
  const was = numbered ? byNumber(what) : asks.find((one) => alike(one.title) === alike(title)),
    old = values.replaces === undefined ? null : byNumber(values.replaces),
    // Asked for again in the same words on a later day, it's a new one.
    gone = !was && letGo().find((one) => alike(one.title) === alike(title) && dayOf(one.at) === dayOf(now));
  if (gone) leaveIt(gone);
  if (old && old === was) throw new Misuse(`ask ${old.number} can't replace itself`);
  const again = values.again === undefined || values.again === "none" ? values.again : byNumber(values.again).number;
  if (!was && !/\s/.test(title)) throw new Misuse("describe what they asked for in at least two words");
  if (was && again >= was.number) throw new Misuse(`ask ${was.number} comes after the one it brings back`);
  if (was && stands === undefined && !Object.keys(values).length)
    throw new Misuse(`that is ask ${was.number} already: say where it stands`);
  if (was && values.at !== undefined && !stands)
    throw new Misuse("--at says when it came to stand somewhere, so say where");
  const at = stands ?? was?.stands ?? "next",
    went = values.at && timeFrom(values.at, now),
    says = oneLine(typed(more, "what came of it")),
    named = values.link?.filter((one) => one !== "none").map((one) => linkFrom(one)),
    // Whoever adds the picture of what came of it seldom knows what else it links to, so the rest stays. Not where it waits on a question,
    // since a doc it links to says whose question that is (isAbout).
    waitsOn = values.question ?? (at === was?.stands && was.questions),
    besides = was && !waitsOn && named?.length === values.link?.length && named?.every((one) => PICTURE.test(one)),
    kept = besides ? was.links.filter((one) => !PICTURE.test(one)) : [],
    links = named && [...kept, ...named];
  if (links?.length > ASK_LINKS_MOST)
    throw new Misuse(
      `${ASK_LINKS_MOST} links are the most, since each is a button on Home${kept.length ? `, and ask ${was.number} keeps ${kept.length} beside a picture: name all it should have, after \`--link none\`` : ""}`,
    );
  if (SAYS_WHY.includes(at) && !says && !(at === was?.stands && was.more))
    throw new Misuse(
      `${at} needs a few words after it: ${{ "needs-you": "what they have to do", answered: "the answer", "not-doing": "why not" }[at]}`,
    );
  const questions = values.question?.map((id) => id.trim()),
    odd = questions?.find((id) => !/^[a-z]{0,2}\d+$/i.test(id));
  if (odd !== undefined) throw new Misuse(`--question takes a question's number, like 227, not "${odd}"`);
  if (values.copy?.length > COPY_MAX)
    throw new Misuse(
      `--copy has ${values.copy.length} characters and ${COPY_MAX} is the most: put it in a doc and --link that`,
    );
  const heard = (input ?? typed(values.said, "--said"))?.trim();
  if (heard === "") throw new Misuse("--said is empty");
  if (heard?.length > SAID_MAX)
    throw new Misuse(
      `--said has ${heard.length} characters and ${SAID_MAX} is the most: give only what they said about this one`,
    );
  const steps = values.step?.map((one) => oneLine(typed(one, "a step"))),
    long = steps?.find((one) => one.length > STEP_MAX);
  if (steps?.length > STEPS_MOST)
    throw new Misuse(`${STEPS_MOST} steps are the most: put more in a doc and --link that`);
  if (long)
    throw new Misuse(`a step has ${long.length} characters and ${STEP_MAX} is the most: "${long.slice(0, 40)}…"`);
  if (steps?.some((one) => !one)) throw new Misuse("a --step is empty");
  if (values.did && (was?.stands !== "needs-you" || stands !== "working"))
    throw new Misuse(
      "--did says they did their part of one that needs them, so it goes with that one's number and `working`",
    );
  for (const name of ["note", "press", "seen"])
    if (values[name] !== undefined && !(numbered && values.own && (values.did || stands)))
      throw new Misuse(`--${name} is for a press in Herdr, which writes it down itself`);
  if (values.seen !== undefined && was.at !== Number(values.seen))
    throw new Error(`ask ${was.number} has changed since they pressed, so it stays as it is`);
  // One a session writes down itself is that session's. HQ writes down everyone's, so its own name says nothing.
  const me = was ? null : terminal,
    by = values.by ?? (me && me.labels?.["tc.agent"] !== "hq" ? nameOf(me) : "");
  // Its row on Home has a button for each of these, and with none there is nothing they can do about it there.
  const whose = by || was?.by;
  if (
    stands === "needs-you" &&
    !(links ?? was?.links)?.length &&
    !(values.copy ?? ((was?.stands === stands || was?.did) && was.copy)) &&
    !(questions ?? (was?.stands === stands && was.questions)) &&
    !(steps ?? ((was?.stands === stands || was?.did) && was.steps)) &&
    !(whose && whose !== "hq")
  )
    throw new Misuse(
      'needs-you takes something they can press on Home: --link <the doc, picture or page>, --copy "<words to paste>", --step "<what to do>", --question <the number of the one that waits for them>, or --by <the session to go to>',
    );
  const project = values.project !== undefined ? projectNamed(values.project) : was ? "" : folder;
  const said = {
      ...(heard && { said: heard }),
      ...(says && { more: says }),
      ...(by && { by }),
      ...(links && { links }),
      ...(values.on && { on: values.on }),
      ...(project && { project }),
      ...(again && { again }),
      ...(values.copy && { copy: typed(values.copy, "what to copy") }),
      ...(steps && { steps }),
      ...(values.did && {
        did: true,
        more: says || `You did your part, and ${/^hq$/i.test(was.by || "hq") ? "HQ" : was.by} checks it`,
      }),
      ...(questions && { questions }),
      ...(values.note !== undefined && { note: { as: values.did ? "did" : stands, words: values.note.trim() } }),
      ...(values.press && { press: values.press }),
      ...(went && { went: new Date(went).toISOString() }),
      ...(values.own && { own: true }),
    },
    change = (one, fields) => appendAsk({ id: one.id, asked: new Date(one.asked).toISOString(), ...fields }, now, one);
  const settles = stands && !isOpen({ stands }) && whose && !project && !was?.project,
    worked = settles && repoOf(whose, linesIn(dayTexts(logDir())));
  if (worked) said.project = worked;
  else if (named && was && !project && !values.link.includes("none")) {
    const known = lostWith(was, { links, on: values.on ?? was.on, by: whose, stands: at });
    if (known) said.project = known;
  }
  const own = was?.number ?? newAsk({ ask: at, asked: said.went ?? new Date(now).toISOString(), title, ...said }, now);
  if (was) change(was, { ...(stands && { ask: stands }), ...(numbered && title && { title }), ...said });
  if (old) change(old, { ask: "dropped", more: `Replaced by ask ${own}` });
  console.log(own);
  if (at === "live" && says && !askSays({ title: title ?? "", more: says }).isSaid) leftOut(`ask-${own}`);
  // A new one may have been asked before, in other words. It's only said: nothing is joined.
  if (!was && !old && again === undefined && !values.own) {
    const earlier = closest(
      asksOf(linesIn(dayTexts(logDir())), true).filter(({ number }) => number !== own),
      title,
    );
    if (earlier.length)
      console.error(
        [
          `activity: asked before? If ask ${own} is one of these again, say so with --again or --replaces:`,
          ...earlier.map(
            (one) => `  ask ${one.number} (${[one.stands, one.more].filter(Boolean).join(": ")}): ${one.title}`,
          ),
        ].join("\n"),
      );
  }
  // One noted down for someone else has only what it's told. A session's own is of the folder it's in, or of none.
  const isFor = values.by !== undefined || me?.labels?.["tc.agent"] === "hq";
  if (!was && !project && isFor && !linkedIn(said) && !placeOf(by))
    console.error(
      `activity: ask ${own} is in ${EVERYDAY}, since nothing says its project. For another: activity ask ${own} --project <repo>`,
    );
}
// The repo a session last closed in. HQ has a hand in all of them, so what it did in one says nothing.
const repoOf = (by, lines) =>
  /^hq$/i.test(by)
    ? ""
    : (lines.findLast((line) => line.repo && line.by?.toLowerCase() === by.toLowerCase())?.repo ?? "");
// The project the sidebar has a session in, also one that runs and closed nothing yet. The sidebar shares that up to a minute late, and is
// the only one here that knows of a cloud session, so Herdr itself is asked too.
function placeOf(by) {
  if (!by || /^hq$/i.test(by)) return "";
  const isIt = (name) => name.toLowerCase() === by.toLowerCase(),
    closed = repoOf(by, linesIn(dayTexts(logDir())));
  if (closed) return closed;
  const shared = Object.entries(sharedNote("tc.projects")?.names ?? {}).find(([name]) => isIt(name))?.[1];
  if (shared) return shared;
  const runs = hcSays("ls")?.terminals?.find((one) => (one.state ?? "live") === "live" && isIt(nameOf(one)));
  return runs?.cwd ? repoAt(runs.cwd) : "";
}
// The project only the links that go said, as askIn in projects.js has it, for one that would be in none without them.
function lostWith(was, now) {
  const linked = !was.project && !linkedIn(now) && linkedIn(was);
  if (!linked) return "";
  // Its session says it for as long as that runs, which is over soon once the request is.
  const place = placeOf(now.by);
  return place ? (isOpen(now) ? "" : place) : projectsKnown().get(linked.toLowerCase());
}
// The projects the log has heard of, as they're written there, the setup's own first.
function projectsKnown() {
  const said = linesIn(dayTexts(logDir())).flatMap(({ repo, project }) => [repo, project]),
    lists = [...LANES.flatMap(({ projects }) => projects), ...Object.values(lanesFrom(lanesText()) ?? {}).flat()],
    known = new Map();
  for (const name of [...lists, ...said])
    if (name && !laneNamed(name) && !known.has(name.toLowerCase())) known.set(name.toLowerCase(), name);
  return known;
}
const LANE_NAMES = LANES.map(({ name }) => name)
  .join(", ")
  .replace(/, ([^,]+)$/, " or $1");
// A project from how it's typed, or a lane's name. One that nothing here has heard of is a slip, but for a new repo's folder.
function projectNamed(words, lanes = true) {
  const name = oneLine(words),
    known = projectsKnown(),
    folder = path.resolve(name.replace(/^~(?=[\\/])/, os.homedir())),
    found = (lanes && laneNamed(name)) || known.get(name.toLowerCase()) || (/[\\/]/.test(name) && repoAt(folder));
  if (found) return found;
  throw new Misuse(
    `no project here is called "${name}". There is ${[...known.values()].join(", ")}${lanes ? `, or a lane: ${LANE_NAMES}` : ""}. A new one goes by its repo's folder`,
  );
}

// This computer's own lists of which project is in which lane.
const lanesPath = () => path.join(logDir(), LANES_FILE);
const lanesText = () => ifThere(() => fs.readFileSync(lanesPath(), "utf8"), "{}");
function ownLanes() {
  const own = lanesFile(lanesText());
  if (!own) throw new Error(`${lanesPath().replaceAll("\\", "/")} can't be read: it takes { "Work": ["a project"] }`);
  return own;
}
// The same to write back with a change. What a reading would drop without a word, like a list that's there twice or a letter in another
// encoding, would be gone for good then, so a file that doesn't read back as it's written is left alone.
function ownLanesWhole() {
  const own = ownLanes(),
    bytes = ifThere(() => fs.readFileSync(lanesPath()), Buffer.from("{}")),
    text = bytes.toString("utf8"),
    unspaced = text.replace(/("(?:\\.|[^"\\])*")|\s+/g, "$1");
  if (!Buffer.from(text).equals(bytes) || unspaced !== JSON.stringify(own))
    throw new Error(
      `${lanesPath().replaceAll("\\", "/")} stays as it is: a change here wouldn't keep all of it as you wrote it, like a lane that's in it twice or a letter written as \\u00e9. Put that right in the file first`,
    );
  return own;
}
function lane(args) {
  const [words, to, ...rest] = parseArgs({ args, allowPositionals: true }).positionals;
  if (words === undefined) {
    ownLanes(); // Says so where it can't be read.
    const own = lanesFrom(lanesText()),
      known = [...projectsKnown().values()],
      wide = Math.max(...LANES.map(({ name }) => name.length)) + 2;
    for (const { name } of LANES)
      console.log(`${name.padEnd(wide)}${known.filter((one) => laneIn(one, own) === name).join(", ")}`.trimEnd());
    return;
  }
  const name = to && laneNamed(to);
  if (!name || rest.length) throw new Misuse(`lane takes a project and where it goes: ${LANE_NAMES}`);
  const project = projectNamed(words, false),
    file = lanesPath();
  // Read once it's this one's turn, or a move by another command in between would be lost.
  const move = () => {
    fs.writeFileSync(`${file}.new`, `${JSON.stringify(movedTo(ownLanesWhole(), project, name), null, 2)}\n`);
    replaceFile(`${file}.new`, file);
  };
  alone(stateDir("lanes.turn"), move, { what: LANES_FILE });
  console.log(`${project} is in ${name} now`);
}
function ended(args, now = Date.now()) {
  const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { close: { type: "string" }, since: { type: "string" } },
    }),
    [by, stands, ...rest] = positionals;
  if (!by || !["live", "unsure"].includes(stands) || rest.length || !values.close)
    throw new Misuse("ended takes a session's name, live or unsure, and --close <file>");
  const saved = fs.statSync(values.close).mtimeMs,
    more = storyIn(fs.readFileSync(values.close, "utf8")).title;
  const lines = linesIn(dayTexts(logDir()));
  // One they've answered is being worked on too, though the log still says it needs them, as Home has it (heardIn).
  const answers = answersOf(lines),
    asks = asksOf(lines),
    its = heardIn(asks, answers, needingDocs()).filter((ask) => ask.by?.toLowerCase() === by.toLowerCase()),
    isDue = ({ stands }) => stands === "working" || stands === "next",
    since = Number(values.since) || saved,
    work = its.filter((ask) => !["answered", "dropped"].includes(ask.stands)),
    // What one rightly waits for, so it's nobody's to settle. One of those `heardIn` changed has its answer.
    waits = (one) => {
      const open = asks.includes(one) ? unanswered(one, answers) : [];
      return waitsFor(one, now)
        ? "it waits for a day"
        : open.length
          ? `it waits for their answer to ${open.join(" and ")}`
          : null;
    },
    // One nobody marked as begun was what the session was for only where it's all that name ever had. Beside others, done ones too, the close can't
    // say which it's about.
    why = (one) =>
      stands === "live" && work.length > 1
        ? `${by} had more than one`
        : mayWaitFor(one, now)
          ? "it waits for a day"
          : isForRun(one, since)
            ? null
            : `it's older than this ${by}`;
  for (const one of its.filter(isDue)) {
    const isNext = one.stands === "next",
      isUnsure = stands === "unsure",
      left = isNext && why(one);
    // The surest reason first. What they say they did is true once somebody looked, and a close can be about anything.
    const stays = one.did
      ? "they did their part and nobody said yet that it's right"
      : ((isNext || isUnsure) && waits(one)) ||
        ((isUnsure || !left) && Math.max(one.at, one.went) > saved && "it changed after that close") ||
        (left && `${left}: say where it stands`) ||
        (isUnsure && `${by} made no commit: say where this stands`);
    if (stays) {
      console.log(`ask ${one.number} still says ${one.stands}, since ${stays}: ${requestTitle(one)}`);
      continue;
    }
    const project = !one.project && repoOf(by, lines);
    appendAsk(
      {
        id: one.id,
        asked: new Date(one.asked).toISOString(),
        ask: stands,
        ...(more && { more }),
        ...(project && { project }),
      },
      now,
      one,
    );
    console.log(`ask ${one.number} is ${stands} now: ${requestTitle(one)}`);
  }
  if (stands !== "live") return;
  // The close is written down by now, whatever becomes of a reminder.
  try {
    remind(now);
  } catch (e) {
    console.error(`activity: can't tell if the day's headline still fits: ${e.message}`);
  }
}
// HQ writes the day's words, and the page hides them once they're behind.
const RECENT = 3; // Days, since a request of today's can be from before it, and all of the log takes seconds.
function remind(now) {
  const lines = linesIn(dayTexts(logDir()).slice(-RECENT)),
    today = dayOf(now);
  if (today !== theDay(now)) return; // Before 5am HQ's words are still the day before's, so there's none to ask for.
  const due = headlineDue(
    summariesOf(lines, now).get(today),
    storiesOf({ entries: entriesOf(lines), asks: asksOf(lines) }),
    today,
  );
  if (due) console.log(due);
}
// The docs that still ask something, or undefined where Herdr hasn't said.
export const needingDocs = () => sharedNote("tc.docs.needs");
// What one of Herdr's pages shares under `key`, or undefined.
function sharedNote(key) {
  try {
    return readJson(path.join(appHome(), "shared.json"))?.[key];
  } catch {}
}
// The day in a few words, for the top of its page in Activity, and its recap once it's over. The last one of a day stands, so it's written
// again as the day goes on.
const SUMMARY_MAX = 200, // Two lines on the page.
  THEME_MAX = 90, // One, or two where it's narrow.
  HAPPENED_MAX = 360,
  HAPPENED_MOST = 3, // Sentences.
  HIGHLIGHT_MAX = 60,
  HIGHLIGHTS = [3, 5],
  DAYS_READ = 7; // How many of the last days Activity always reads.
function summary(args, now = Date.now()) {
  const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        next: { type: "string" },
        you: { type: "string" },
        theme: { type: "string" },
        happened: { type: "string" },
        highlight: { type: "string", multiple: true },
        day: { type: "string" },
      },
    }),
    [words, ...rest] = positionals,
    { theme, happened, highlight } = values,
    called = (name) => (name === "now" ? "what's different now" : `--${name}`);
  const says = Object.fromEntries(
    Object.entries({ now: words, next: values.next, you: values.you, theme, happened })
      .map(([name, value]) => [name, oneLine(typed(value, called(name)))])
      .filter(([, value]) => value),
  );
  if (!says.now && (!says.theme || says.next || says.you)) throw new Misuse("what's different now is missing");
  if (rest.length) throw new Misuse(`what's different now goes in one pair of quotes, not also "${rest[0]}"`);
  if (!says.theme && (says.happened || highlight))
    throw new Misuse(
      `${says.happened ? "--happened" : "--highlight"} is part of a day's recap, which opens with its --theme`,
    );
  for (const [name, value] of Object.entries(says)) {
    const most = { theme: THEME_MAX, happened: HAPPENED_MAX }[name] ?? SUMMARY_MAX;
    if (value.length > most)
      throw new Misuse(
        `${called(name)} has ${value.length} characters and ${most} is the most: ${name === "happened" ? "it's read in ten seconds" : "each is one line to read at a glance"}`,
      );
  }
  if (says.theme && headlineOf(says.theme).rest)
    throw new Misuse("--theme is one sentence, which names what the day was about: the rest goes in --happened");
  const many = sentences(says.happened ?? "").length;
  if (many > HAPPENED_MOST) throw new Misuse(`--happened has ${many} sentences and ${HAPPENED_MOST} is the most`);
  // A recap is the retro's, whose day goes on to 5am.
  const day = dayAsked([values.day ?? (says.theme ? theDay(now) : dayOf(now))]);
  if (says.theme && day > dayOf(now)) throw new Misuse(`${day} is still to come, so it has no recap`);
  if (highlight) says.highlights = highlightsOf(highlight, day);
  // In the day's own file, where whoever reads only that day has it. One from before the log has none.
  const isKept = says.theme && fs.existsSync(path.join(logDir(), dayFile(day)));
  const line = { id: `summary-${newId(now)}`, day, summary: says };
  append(line, now, logDir(), isKept ? { day } : {});
  // Activity reads only the last days again, and goes by this for one its month has counted already.
  if (isKept && day <= dayOf(new Date(now).setDate(new Date(now).getDate() - DAYS_READ))) append(line, now);
  console.log(`On top of ${day} in Activity.`);
}
// A recap's highlights as { says, link }, from "a few words => what it's about". A link nobody could follow would be a dead word on the page, so
// each is looked for: a story in the days around, a doc that exists, or an address the log has.
function highlightsOf(given, day) {
  const [least, most] = HIGHLIGHTS;
  if (given.length < least || given.length > most)
    throw new Misuse(
      `a recap has ${least} to ${most} highlights, or none on a quiet day, and this has ${given.length}`,
    );
  const all = dayFiles(logDir()),
    at = all.findLastIndex((name) => dayIn(name) <= day),
    near = all.slice(Math.max(0, at - RECENT), at + RECENT + 1),
    lines = linesIn(near.map((name) => fs.readFileSync(path.join(logDir(), name), "utf8"))),
    entries = entriesOf(lines),
    asks = asksOf(lines),
    stories = storiesOf({ entries, asks });
  return given.map((one) => {
    const [, words, to] = /^(.*\S)\s+=>\s+(\S.*)$/.exec(oneLine(typed(one, "--highlight"))) ?? [];
    if (!words) throw new Misuse(`a highlight is "<a few words> => <what it's about>", not "${one.slice(0, 60)}"`);
    if (words.length > HIGHLIGHT_MAX)
      throw new Misuse(
        `a highlight has ${words.length} characters and ${HIGHLIGHT_MAX} is the most, since it's a few words: "${words}"`,
      );
    const link = highlightTo(to, { entries, asks }),
      story = stories.find((story) => holds(story, link)),
      isId = !/[/\\]/.test(link);
    if (isId && !story)
      throw new Misuse(
        `nothing in Activity around ${day} is ${to}: a highlight leads to a finished request's number, an entry's id or its commit (\`activity --json ${day}\` has them), a doc, or a web address the log has`,
      );
    if (story && [story, ...story.asks].some(({ title }) => alike(title) === alike(words)))
      throw new Misuse(`"${words}" is that story's own title, which stands in the list under it: say why it matters`);
    return { says: words, link };
  });
}
// Where a highlight leads, as the log has it: an entry by its commit, so it opens there and not on GitHub.
function highlightTo(to, { entries, asks }) {
  const number = /^(?:ask[- ]?|#)?(\d{1,6})$/i.exec(to)?.[1],
    sha = /^[0-9a-f]{7,40}$/i.test(to) ? to.toLowerCase() : /\/commit\/([0-9a-f]{7,40})/i.exec(to)?.[1].toLowerCase();
  if (number) return `ask-${number}`;
  const its = (fits) => entries.find(({ links }) => links.some(fits));
  const pushed = sha && its((link) => link.toLowerCase().includes(`/commit/${sha}`));
  if (pushed) return pushed.id;
  if (/^https?:\/\//i.test(to)) {
    if (its((link) => link === to) || asks.some(({ links }) => links.includes(to))) return to;
    throw new Misuse(`the log has nothing with ${to}: lead to what it's about, or give that its --link first`);
  }
  return entries.some(({ id }) => id === to) ? to : /[/\\~]|\.md$/i.test(to) ? linkFrom(to, "a highlight's") : to;
}
const isOpen = (one) => ASK_OPEN.includes(one.stands);
// Asks are read in the order they're written, so a line never goes to a day before the newest there is, as it would once a
// clock went back over midnight. One that was finished isn't in the last days Home reads, so the whole of it goes first.
const appendAsk = (line, now, was = null, whole = was && !isOpen(was) ? [was] : []) =>
  append(line, now, logDir(), {
    day: [dayOf(now), dayIn(dayFiles(logDir()).at(-1) ?? "") ?? ""].sort().at(-1),
    before: whole.map(askLine),
  });
const asksNow = (dir = logDir()) => asksOf(linesIn(dayTexts(dir)));
// What they said they don't need any more, on Home.
const letGo = () => asksOf(linesIn(dayTexts(logDir())), true).filter((one) => one.stands === "dropped" && one.before);
// Two sessions can take the same number at once. The one whose line comes first has it (asksOf), and the other takes the next.
// One that was dropped keeps its number, so a new ask never takes it over.
function newAsk(line, now) {
  for (;;) {
    const number = Math.max(0, ...linesIn(dayTexts(logDir())).map((line) => askNumber(line.id))) + 1;
    appendAsk({ id: `ask-${number}`, ...line }, now);
    const first = linesIn(dayTexts(logDir())).find((one) => askNumber(one.id) === number);
    if (first.title === line.title && first.asked === Date.parse(line.asked)) return number;
  }
}

// ---- what programs write

// As plugins/tc/skills/retro/day.mjs finds it: any mark may lead it, and the text may be on the next line.
const CHECKS = /^[^\p{L}\p{N}\n]*Checks[*_`]*:[*_`]*[ \t]*\r?\n?[ \t]*([^\s*_].*)$/mu;
// A session started only to try something, by its name or its folder.
const TRIAL_NAME = /^test-|probe$/;
const real = (folder) => {
  try {
    return fs.realpathSync.native(folder);
  } catch {
    return path.resolve(folder);
  }
};
const inside = (folder, file) => {
  const to = path.relative(folder, file);
  return !to.startsWith("..") && !path.isAbsolute(to);
};
export const leaves = (cwd, by, repo, out = LEAVE_OUT) =>
  isTrialFolder(cwd) || TRIAL_NAME.test(by) || out.includes(repo);
const isTrialFolder = (cwd) =>
  /[\\/]scratchpad(?:[\\/]|$)|^(?:\/private)?\/tmp\//.test(cwd) || inside(real(os.tmpdir()), real(cwd));

// A closing message as its first sentence, the few after it, and what its first paragraph links. The
// rules it was written under put the whole outcome first.
export function storyIn(message) {
  const parts = uncoded(message)
    .replace(/^#{1,6} .*$/gm, "\n")
    .split(/\n\s*\n/)
    .map((part) => part.split(CHECKS)[0].trim());
  const kept = parts.filter((part) => part && !/^(\||>|[-*] |\d+\. |!\[|-{3,}$)/.test(part)),
    says = (part) => !isOnlyMarks(plain(part)); // An emoji on a line of its own says nothing yet.
  const [first = "", ...rest] = kept.some(says) ? kept.filter(says) : kept,
    words = activityTitle(plain(first));
  // A sentence ends at a mark before a capital or a digit, so "e.g. this" and "v2.1" don't end one.
  const end = /[.!?]["')\]]?(?=\s+["'(]?[\p{Lu}\p{N}])/u.exec(words),
    whole = end ? words.slice(0, end.index + end[0].length) : words;
  const title = cut(whole.replace(/[.:]$/, ""), TITLE_MAX - 1),
    after = words.slice(whole.length).trim();
  return {
    title,
    more: cut([title.endsWith("…") ? words : after, ...rest.map(plain)].filter(Boolean).join("\n"), STORY_MAX),
    links: linksIn(first),
  };
}
// What a paragraph links, and the docs it names by their path in code, each as it can be opened.
function linksIn(text) {
  const linked = [...text.matchAll(/\]\((?:<([^<>\n]+)>|((?:[^()\s]|\([^()\n]*\))+))\)/g)].map(
    ([, angled, bare]) => angled ?? bare,
  );
  const named = [...text.matchAll(/`((?:~|[A-Z]:|\/)[\\/]?[^`\n]+\.md)`/g)].map(([, file]) => file);
  return [...new Set([...linked.map((to) => (/^https?:/i.test(to) ? to : fileAt(to))), ...named.map(fileAt)])];
}
function fileAt(link) {
  let file = link.replace(/^file:\/\/\/?(?=[A-Z]:|\/)/i, "").replace(/(\.md)#.*$/i, "$1");
  try {
    file = decodeURIComponent(file);
  } catch {}
  return file.replace(/^~(?=[\\/])/, os.homedir()).replaceAll("\\", "/");
}
// A plan, research or report of the person's, in the folders they are kept in.
const isDoc = (link) =>
  /\.md$/i.test(link) &&
  ["docs", ".claude/plans"].some((folder) => inside(path.join(os.homedir(), folder), path.resolve(link)));

const git = (cwd, ...args) => {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      timeout: 5000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
};
// A repo by the folder of its main checkout, which every worktree of it shares.
function repoAt(cwd) {
  const common = git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir");
  return common ? path.basename(/[\\/]\.git$/.test(common) ? path.dirname(common) : common, ".git") : "";
}
const mainBranch = (cwd) =>
  git(cwd, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "") ||
  ["main", "master"].find((name) => git(cwd, "rev-parse", "-q", "--verify", `refs/remotes/origin/${name}`)) ||
  "main";

// What a push and a closing message of one session share: the id that Claude Code and OpenCode each give
// the commands a session runs, and its terminal's for anything else.
const sessionHere = () =>
  process.env.OPENCODE_SESSION_ID || process.env.CLAUDE_CODE_SESSION_ID || process.env.HC_TERMINAL_ID || "";

function close(input, now = Date.now()) {
  const said = JSON.parse(input),
    cwd = said.cwd || process.cwd(),
    message = said.last_assistant_message ?? "";
  // One entry a day, however many sessions it stops.
  const limit = said.hook_event_name === "StopFailure" && said.error === "rate_limit";
  if (!limit && (said.hook_event_name === "StopFailure" || !CHECKS.test(uncoded(message)))) return;
  const by = whoami() || oneLine(said.name || titleIn(transcriptTail(said.transcript_path))),
    repo = repoAt(cwd);
  if (leaves(cwd, by, repo)) return;
  if (limit)
    return append(
      {
        id: `limit-${dayOf(now)}`,
        kind: "wrong",
        title: "The usage limit stopped work",
        ...(message && { more: cut(oneLine(message), STORY_MAX) }),
        ...(by && { by }),
      },
      now,
    );

  const session = oneLine(said.session_id),
    { title, more, links } = storyIn(message);
  if (!title) return;
  const dir = logDir(),
    lines = session ? linesIn(dayTexts(dir).slice(-2)) : [],
    main = `origin/${mainBranch(cwd)}`;
  const missing = (at, commit) => Number(git(cwd, "rev-list", "--count", `${at}..${commit}`));
  // Whether `at` has a commit's work. A squash merge leaves the commit itself out, and then merging it changes nothing.
  const has = (at, commit) =>
    !missing(at, commit) ||
    git(cwd, "merge-tree", "--write-tree", at, commit) === git(cwd, "rev-parse", `${at}^{tree}`);
  const sha = git(cwd, "rev-parse", "-q", "--verify", "HEAD"),
    branch = git(cwd, "branch", "--show-current"),
    ahead = missing(main, "HEAD");
  const recent = lines.filter(
    (line) => line.closed && line.session === session && (line.repo ?? "") === repo && now - line.at < SAME_WORK_MS,
  );
  // The message this one goes on from. While commits wait, that's one from this branch or on this very commit, so a
  // branch begun on top of another is work of its own. With none waiting, it's the last one whose work went out since
  // the session last spoke with none waiting.
  const goesOn = (line) => line.sha === sha || (branch && line.branch === branch);
  const spoke = recent.findLast((line) => !line.ahead),
    wentOut = (line) => has("HEAD", line.sha) && !(spoke && has(spoke.sha, line.sha));
  const before = ahead ? recent.findLast(goesOn) : (recent.findLast(wentOut) ?? recent.at(-1));
  // A doc handed over while its work still waits to go out is that work's plan, not something new to read.
  const doc = !ahead && links.some(isDoc);
  // Commits that wait after the last message's own went out are other work, and so is a doc after one that isn't
  // still there to read. The log can know of a merge before a fetch does.
  const waits = (commit) =>
    !lines.some((line) => line.merged && line.sha === commit && (line.repo ?? "") === repo) && !has(main, commit);
  const other =
    (ahead && before?.sha !== sha && !(before?.sha && waits(before.sha))) ||
    (doc && entriesOf(lines).find((entry) => entry.id === before?.id)?.kind !== "read");
  // Two OpenCode windows can tell of one message at once, so a session's new entry is named by what it said that day.
  const same = before && !other,
    id = same
      ? before.id
      : session
        ? createHash("sha256")
            .update([dayOf(now), session, sha, message].join("\n"))
            .digest("hex")
            .slice(0, 12)
        : newId(now);
  // The previous entry can still point to its report even after this append succeeds.
  const report = `${dayOf(now)}-${newId(now)}.md`;
  fs.mkdirSync(path.join(dir, REPORTS), { recursive: true });
  fs.writeFileSync(path.join(dir, REPORTS, report), message, { flag: "wx" });
  // This work began after the last of the session's that went out, in any repo, by its own push or by one that carried it.
  const own = new Set(lines.filter((line) => line.closed && line.session === session).map((line) => line.sha));
  const passed = weighed(lines).filter((line) => line.push === "passed" && line.sha !== sha),
    after = (failed) =>
      passed
        .filter((line) => line.repo === failed.repo && startOf(line) > startOf(failed))
        .sort((a, b) => startOf(a) - startOf(b))[0];
  const fixed = lines.filter((line) => line.push === "failed" && line.session === session).map(after); // Whoever's push passed after one of its own failed took that work live too.
  const out = passed.filter(
    (line) => fixed.includes(line) || line.session === session || line.carries?.some((one) => own.has(one)),
  );
  const wentAt = Math.max(0, ...out.map((line) => line.since || line.at)),
    began = session && firstTyped(said.transcript_path, wentAt);
  const stopped = lines.findLast((line) => line.closed && line.session === session && (line.repo ?? "") === repo),
    { resumed, reviewed } = session
      ? landingIn(transcriptTail(said.transcript_path), {
          held: stopped?.ahead ? stopped.at : 0,
          began: wentAt || began,
        })
      : {};
  append(
    {
      id,
      closed: true,
      session,
      sha,
      branch,
      ahead,
      title,
      more,
      by,
      repo,
      links,
      report,
      doc,
      ...(began && { began: new Date(began).toISOString() }),
      ...(resumed && { resumed: new Date(resumed).toISOString() }),
      ...(reviewed && { reviewed: new Date(reviewed).toISOString() }),
    },
    now,
  );
}

// The commits that closing messages waited on and this push took to main. A branch is often rebased on its way there, by its
// own session or by one that lands several, which gives its commits other names, and a commit keeps the time it was
// written and its subject through that. Only what's new since the last push CI passed counts, so one after a failed push
// has what that one brought, and what was reverted on the way is left out. `from` is the last one that passed, and `undone` what was
// reverted since. As { carries, from, undone }.
function carried(cwd, repo, branch, sha, since) {
  const lines = linesIn(dayTexts(logDir()).slice(-3)),
    here = lines.filter((line) => (line.repo ?? "") === repo);
  const waited = [...new Set(here.filter((line) => line.closed && line.ahead && line.sha).map((line) => line.sha))];
  const before = here
    .filter((line) => line.push === "passed" && line.branch === branch && line.sha !== sha && startOf(line) < since)
    .sort((a, b) => startOf(a) - startOf(b))
    .at(-1);
  if (!waited.length || !before) return { carries: [] };
  const commits = (...args) =>
    git(cwd, "log", "--format=%H%x09%at %s", ...args)
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t"));
  const undone = new Set(),
    arrived = new Set();
  // Newest first, so a revert that was itself reverted undoes nothing.
  for (const one of git(cwd, "log", "-z", "--topo-order", "--format=%H%x09%at %s%x09%b", `${before.sha}..${sha}`)
    .split("\0")
    .filter(Boolean)) {
    const [name, written, body = ""] = one.split("\t");
    if (undone.has(name)) continue;
    for (const [, back, merge] of body.matchAll(
      /This reverts commit ([0-9a-f]{40})(?:, reversing\s+changes made to ([0-9a-f]{40}))?/g,
    )) {
      undone.add(back);
      if (merge) for (const name of git(cwd, "rev-list", `${merge}..${back}`).split("\n")) undone.add(name);
    }
    arrived.add(written);
  }
  const carries = arrived.size
    ? commits("--no-walk", "--ignore-missing", ...waited)
        .filter(([, written]) => arrived.has(written))
        .map(([name]) => name)
    : [];
  return { carries, from: before.sha, undone };
}

// The commits a push took to the main branch, the newest first, by Git's own note of where that branch was before it. Only
// a push made here has one: what a fetch brought can be anyone's. One that landed another session's work, as `carried` found
// it, says so by that `session`, since the entry of each is told by its own. What such a session had in an earlier push that no CI run
// ever passed is here too, or its entry would keep an old report's words and this push's link (seven did on 2026-12-31).
const COMMITS_MOST = 200; // It was 30 until 12/27, when a push of 40 left four sessions' work told by "in local commit 5b50e00ed".
function commitsOf(cwd, repo, branch, sha, { carries, from, undone }) {
  const moves = git(cwd, "reflog", "show", "--format=%H %gs", `refs/remotes/origin/${branch}`).split("\n"),
    i = moves.findIndex((line) => line === `${sha} update by push`),
    was = moves[i + 1]?.split(" ")[0];
  const isOwnPush = i >= 0 && Boolean(was);
  if (!isOwnPush && !carries.length) return [];
  const base = carries.length ? from : was;
  // A rebase keeps when a commit was written and its subject. The session with the fewest names it, for one built on another's, this one's own too, and on a tie the one that closed first.
  const mine = sessionHere(),
    theirs = new Map(),
    waited = !carries.length
      ? []
      : linesIn(dayTexts(logDir()).slice(-3)).filter(
          (line) => line.closed && line.ahead && line.session && line.repo === repo && carries.includes(line.sha),
        );
  // Only as many as it waited with are its own: under them can be what others had on main by then, also from a push that never passed.
  const wrote = [...new Map(waited.toReversed().map((line) => [line.sha, line]))].map(([tip, { session, ahead }]) => ({
    session,
    all: git(cwd, "log", "--first-parent", `-${ahead}`, "--format=%at %s", `${base}..${tip}`)
      .split("\n")
      .filter(Boolean),
  }));
  for (const { session, all } of wrote.sort((a, b) => b.all.length - a.all.length))
    for (const one of all) theirs.set(one, session);
  const logged = (range) =>
    git(cwd, "log", "--no-merges", `-${COMMITS_MOST}`, "--format=%H%x00%at %s%x00%s%x00%b%x01", range)
      .split("\x01")
      .map((one) => one.trim())
      .filter(Boolean)
      .map((one) => {
        const [sha, wrote, title, body] = one.split("\0"),
          session = theirs.get(wrote);
        return {
          sha,
          title: plain(title),
          more: summaryIn(untrailed(body)),
          ...(session && session !== mine && { session }),
        };
      });
  const own = isOwnPush ? logged(`${was}..${sha}`) : [],
    earlier = carries.length ? logged(`${from}..${isOwnPush ? was : sha}`) : [];
  return [...own, ...earlier.filter((one) => one.session && !undone.has(one.sha))].slice(0, COMMITS_MOST);
}
// A commit's message without the lines at its end that are for programs, like "Co-Authored-By: ".
function untrailed(body) {
  const parts = body.trim().split(/\n\s*\n/);
  while (
    parts.length &&
    parts
      .at(-1)
      .split("\n")
      .every((line) => /^[A-Za-z][\w-]*: /.test(line))
  )
    parts.pop();
  return parts.join("\n\n");
}

function pushed(args) {
  const {
    values,
    positionals: [result],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      branch: { type: "string" },
      commit: { type: "string", default: "HEAD" },
      since: { type: "string" },
      at: { type: "string" },
      by: { type: "string" },
      title: { type: "string" },
      link: { type: "string", multiple: true },
    },
  });
  if (!["passed", "failed"].includes(result) || !values.branch)
    throw new Misuse("pushed takes passed or failed, and --branch");
  const cwd = process.cwd(),
    repo = repoAt(cwd),
    by = values.by ?? whoami(),
    at = values.at === undefined ? Date.now() : Number(values.at);
  if (!Number.isSafeInteger(at) || at <= 0 || at > Date.now() + 864e5)
    throw new Misuse("The push date is in the future or invalid.");
  if (values.branch !== mainBranch(cwd) || leaves(cwd, by, repo) || tooOld(at, logDir())) return;
  const sha =
    git(cwd, "rev-parse", "-q", "--verify", `${values.commit}^{commit}`) ||
    (values.by !== undefined && /^[0-9a-f]{40}$/.exec(values.commit)?.[0]);
  if (!sha) throw new Misuse(`${values.commit} isn't a commit here`);
  const since = Number(values.since) * 1000 || at,
    landed = carried(cwd, repo, values.branch, sha, since),
    { carries } = landed;
  append(
    {
      id: `push-${sha.slice(0, 12)}`,
      push: result,
      sha,
      since: new Date(since).toISOString(),
      ...(carries.length && { carries }),
      ...(values.by === undefined && { session: sessionHere() }),
      branch: values.branch,
      repo,
      by,
      title: git(cwd, "log", "-1", "--format=%s", sha) || values.title, // GitHub cuts a long one, so that is for a commit that isn't here.
      links: values.link ?? [],
      commits: commitsOf(cwd, repo, values.branch, sha, landed),
    },
    at,
  );
}

// A merged pull request is told by its own title and what its description says first, which are about all of it. The last
// message of a session on its branch, since the one before it merged, is only its last step, and says whose it is.
function merged(args) {
  const {
    values,
    positionals: [url = ""],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      branch: { type: "string" },
      title: { type: "string" },
      more: { type: "string" },
      at: { type: "string" },
      by: { type: "string" },
    },
  });
  if (!/^https?:\/\/\S+$/i.test(url) || !values.branch || !oneLine(values.title))
    throw new Misuse("merged takes the pull request's address, --branch and --title");
  const cwd = process.cwd(),
    repo = repoAt(cwd),
    by = values.by ?? "",
    at = values.at === undefined ? Date.now() : Number(values.at),
    dir = logDir();
  if (!Number.isSafeInteger(at) || at <= 0 || at > Date.now() + 864e5)
    throw new Misuse("The merge date is in the future or invalid.");
  if (leaves(cwd, by, repo) || tooOld(at, dir)) return;
  const lines = linesIn(dayTexts(dir)),
    here = lines.filter((line) => line.repo === repo && line.branch === values.branch);
  if (lines.some((line) => line.merged === url)) return;
  const before = Math.max(0, ...here.filter((line) => line.merged && line.at <= at).map((line) => line.at));
  // One that closes a little after the merge, like "it's merged", is still about it, unless it's on a later commit.
  const about = here.filter((line) => line.closed && line.at > before && line.at < at + SAME_WORK_MS),
    was = about.findLast((line) => line.at <= at);
  const last = about.findLast((line) => !was || line.at <= at || line.sha === was.sha);
  const whole = activityTitle(plain(bare(oneLine(values.title)))),
    title = cut(whole, TITLE_MAX - 1),
    more = [title !== whole && whole, values.more?.trim()].filter(Boolean).join("\n");
  // Two windows can tell of one merge at once, so without a message its address names the entry. So it does
  // when another pull request has the message's entry, as when the last one from this branch was told of late.
  const id =
    last && !lines.some((line) => line.merged && line.id === last.id)
      ? last.id
      : `merged-${createHash("sha256").update(url).digest("hex").slice(0, 12)}`;
  const { title: step = "", links = [], report = "", sha = "", session = "" } = last ?? {};
  append(
    {
      id,
      kind: "shipped",
      merged: url,
      title,
      more,
      last: step,
      by: last?.by ?? by,
      repo,
      branch: values.branch,
      sha,
      session,
      links,
      report,
    },
    at,
  );
}

// ---- answers typed in chat

// Herdr can be writing the file, so a read that fails is tried twice more. After that it throws, since "no questions" would
// lose the answer in a message: OpenCode's plugin tells it again at the next turn.
function readJson(file) {
  for (let tries = 3; ; tries--) {
    try {
      return JSON.parse(ifThere(() => fs.readFileSync(file, "utf8"), "null"));
    } catch (err) {
      if (tries === 1) throw new Error(`the open questions couldn't be read: ${err.message}`);
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}
const appHome = () => process.env.HERDR_APP_HOME || path.join(os.homedir(), ".config", "herdr-app");

// The questions open now: those in docs, which Docs keeps in the app's shared state, and those on HQ's
// board. One on both is the doc's, but where the board words it or a choice another way its own is there too, since HQ is
// answered by its letters: see `heardOf`. Each is { id, key, title, options, path, to, who, board }.
export function openQuestions(shared, board, home = os.homedir()) {
  const docs = (shared?.["tc.docs.questions"] ?? [])
    .filter((doc) => doc.needs)
    .flatMap((doc) =>
      doc.questions.map((q) => ({
        ...q,
        path: doc.path,
        to: doc.to?.address ?? null,
        who: doc.to?.name ?? "",
        kept: shared["tc.docs.answers"]?.[doc.key]?.said?.[q.key],
      })),
    );
  const own = Object.values(shared?.["tc.side.answers"]?.said ?? {});
  const listed = board ? questionsOn(board, home.replaceAll("\\", "/")) : [];
  const inDocs = (q) => docs.find((doc) => doc.path === q.doc && doc.id === q.number),
    other = (q, doc) =>
      !sameQuestion(q.text, plain(doc.title)) ||
      q.options.some((one) =>
        one.label
          ? !sameChoice(one.letter, q.options, doc.options)
          : !doc.options.some((its) => its.letter === one.letter),
      );
  return [
    ...docs,
    ...listed
      .filter((q) => !inDocs(q) || other(q, inDocs(q)))
      .map((q) => ({
        id: q.number,
        key: `board-${q.number}`,
        title: q.text,
        options: q.options,
        path: q.doc,
        to: null,
        who: q.who,
        terminal: q.terminal,
        board: true,
        kept: inDocs(q)?.kept ?? own.find((one) => one.asked?.id === q.number),
      })),
  ];
}
const questionsNow = () =>
  openQuestions(
    readJson(path.join(appHome(), "shared.json")),
    ifThere(() => fs.readFileSync(path.join(os.homedir(), ".local/state/hq/board.md"), "utf8"), ""),
  );
// Whose questions a session hears the answers to: HQ all of them, and any other its own.
const heardBy = (me) => (ask) => me.labels?.["tc.agent"] === "hq" || (ask.to && ask.to === me.address);
// The ones it hears, once each: what is said to HQ is of its board's choices, not the doc's.
const heardOf = (asks, me) =>
  asks
    .filter(heardBy(me))
    .filter(
      (ask, _, heard) => ask.board || !heard.some((one) => one.board && one.path === ask.path && one.id === ask.id),
    );

// Writes down `found`, each { ask, pick, note }, unless that is what stands. The same letter for a question that took over
// the number, or for a choice in other words, is another answer. One that came back can be answered in the
// same words again, and one answered another way since `typedAt` stays, by when that was typed, since both can be read
// late. The sidebar takes an answer a moment later. A session that marks an answer itself can be wrong, or have been misled by
// something it read, so that one is `marked`, and never stands in for the person's own.
const TAKEN_MS = 60_000;
// Whether a logged answer was to the question `ask` is now, and gave the choice it has now. Docs logs all a choice without a
// name says, and the questions here have its first sentence.
function isTo(one, ask) {
  const [now] = recorded([ask], { [ask.key]: { pick: one.pick, note: one.note } }, {}),
    [was, is] = [one.says, now.says ?? ""].map(alike);
  return (
    !(ask.board && one.who && one.who !== ask.who) &&
    sameQuestion(one.title, now.title) &&
    (was === is || (Boolean(is) && was.startsWith(`${is}. `)))
  );
}
function unsaid(found, now, typedAt = now, marked = false) {
  const before = answersIn(dayTexts(logDir()).slice(-2)),
    same = ({ ask, pick, note }) => {
      const last = before.findLast((one) => one.key === ask.key && one.doc === (ask.path ?? ""));
      return (
        last &&
        (marked || !last.marked) &&
        ((last.typedAt ?? last.at) > typedAt ||
          (isTo(last, ask) &&
            (ask.kept?.sent || (!ask.kept?.returned && typedAt - last.at < TAKEN_MS)) &&
            last.pick === (pick ?? "") &&
            // What they typed with a pick says more than the bare pick a session marks after it.
            ((marked && !last.marked && pick) || last.note === (note ?? "").trim())))
      );
    };
  return found.filter((one) => !same(one));
}
const saidIn = (fresh) => Object.fromEntries(fresh.map(({ ask, pick, note }) => [ask.key, { pick, note }]));
function askerOf({ to, board, terminal, who }, me, session) {
  const address = board ? (terminal ?? (who === "hq" ? me.address : null)) : to;
  if (!address) return;
  if (address === me.address) return session || me.labels?.["tc.session"];
  const worker = hcSays("get", address);
  return worker?.status && worker.address === address ? worker.labels?.["tc.session"] : undefined;
}
const asAnswers = (fresh, me, { typedAt, marked, session } = {}) =>
  recorded(
    fresh.map(({ ask }) => ask),
    saidIn(fresh),
    {},
  ).map((answer, i) => ({
    ...answer,
    asker: askerOf(fresh[i].ask, me, session),
    ...(fresh[i].ask.to && { to: fresh[i].ask.to }),
    typed: me.address,
    ...(typedAt && { typedAt }),
    ...(marked && { marked }),
  }));
function writeAnswers(found, me, now, how) {
  const fresh = unsaid(found, now, how.typedAt, how.marked),
    asks = fresh.map(({ ask }) => ask);
  if (!asks.length) return [];
  const said = saidIn(fresh),
    paths = [...new Set(asks.map((ask) => ask.path).filter(Boolean))],
    who = [...new Set(asks.map((ask) => ask.who).filter(Boolean))];
  const answers = asAnswers(fresh, me, how);
  append(
    {
      id: newId(now),
      kind: "decided",
      ...decision(asks, said),
      by: who.length === 1 ? who[0] : "",
      links: paths.filter((file) => fs.existsSync(file)),
      answers,
    },
    now,
  );
  return asks;
}

// Whether something else sent the message, though it reads as typed. The first prompt of a session started with one, like HQ's
// brief to a worker, is told by its command, since Claude Code's transcript calls that typed too. For any other the transcript
// says who sent it, a moment later at times, and one it doesn't say that of counts, or a real answer would be lost.
function isSent(message, me, transcript) {
  const commands = [me.argv, me.foreground?.argv].filter(Array.isArray).flat();
  if (commands.some((one) => typeof one === "string" && sameWords(one, message))) return true;
  if (typeof transcript !== "string") return false;
  const since = Date.now() - 30_000; // An older line can have the same words.
  for (let tries = 5; tries; tries--) {
    const isTheirs = typedByPerson(transcriptTail(transcript), message, since);
    if (isTheirs !== null) return !isTheirs;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
  return false;
}

// OpenCode's plugin can only read a message once its turn starts, so it says when it was typed.
function said(input, now = Date.now()) {
  const { prompt: message, typed_at: typedAt, transcript_path: transcript, session_id: session } = JSON.parse(input);
  if (typeof message !== "string" || !process.env.HC_TERMINAL_ID || !isTyped(message)) return;
  const open = questionsNow();
  // Asking who this is takes a program of its own, so only for a message that may answer one. A number two
  // docs share is one question again among the session's own.
  if (!open.some((ask) => ask.id && message.toLowerCase().includes(String(ask.id).toLowerCase()))) return;
  const me = myTerminal();
  if (!me) throw new Error("hc didn't say which terminal this is, so what this message answers wasn't written down");
  if (isSent(message, me, transcript)) return;
  const before = lately(),
    found = answersTyped(message, heardOf(open, me));
  writeAnswers(
    found.filter(({ ask }) => !mayMeanAnother(before, ask, me, now)),
    me,
    now,
    { typedAt: Number.isFinite(typedAt) ? typedAt : now, session },
  );
}

const isNobodys = (ask) => !ask.to && !ask.board,
  sameId = (ask, id) => String(ask.id).toLowerCase() === id.toLowerCase();
// The open questions numbered `id` that `me` can answer. Its own comes before a doc's whose session has closed or was
// never known, which it can be with no other open question of that number. HQ hears every agent's, so none of those comes
// first for it. Two docs often share a number, so `doc` says which where that isn't clear.
function numbered(open, id, me, doc = null) {
  const all = open.filter((ask) => sameId(ask, id) && (!doc || ask.path === doc)),
    heard = heardOf(all, me),
    own = heard.filter((ask) => ask.board || ask.to === me.address);
  if (heard.length) return own.length && heard.every((ask) => own.includes(ask) || isNobodys(ask)) ? own : heard;
  // HQ's board can have a doc's question too, in words of its own, which only HQ answers by.
  const others = all.filter((ask) => !ask.board || !all.some((one) => !one.board && one.path === ask.path));
  return others.every(isNobodys) || doc ? others.filter(isNobodys) : [];
}
// Whether another doc's question with this number was answered lately, so the number may still mean that one. `told`
// says whose answers count.
const isTaken = (before, ask, told = () => true) =>
  before.some((one) => one.id === String(ask.id) && one.doc !== (ask.path ?? "") && told(one));
const toldTo = (me) => (one) => one.to === me.address || one.typed === me.address;
const lately = () => answersIn(dayTexts(logDir()).slice(-2));
// Whether a number is a second thought on another doc's question, for one that isn't this session's own. Agents share low
// numbers all day, and one typed to HQ is held back without a word, so only the last answer counts, within the hour.
const CORRECTED_MS = 60 * 60_000;
function mayMeanAnother(before, ask, me, now) {
  if (ask.board || ask.to === me.address) return false;
  const last = before.findLast((one) => one.id === String(ask.id) && toldTo(me)(one));
  return Boolean(last) && last.doc !== (ask.path ?? "") && now - last.at < CORRECTED_MS;
}

// The open questions a decision's title says it answers, as decision.js writes one: "20c, 21a and 22: The list". So
// a session that logs what was decided in chat needn't mark them as well. A title is a weak word for an answer, so it
// has to give the choice in the choice's own words, and never replaces an answer, or a pick or a note still to send. One with no
// letter was answered in words, so that takes `activity answer`. A letter counts as a capital too, which is how it shows in the app.
const TAG = "[A-Z]{0,2}\\d{1,4}[a-zA-Z]?",
  TAGGED = new RegExp(`^(${TAG}(?:(?:, | and |, and )${TAG})*): (.+)$`);
// Each choice's words start the title or follow a ";", and end there, so "No" isn't in "Nothing moves".
const says = (words, choice) =>
  Boolean(choice) &&
  words
    .toLowerCase()
    .split("; ")
    .some((_, i, parts) => {
      const from = parts.slice(i).join("; ");
      return from.startsWith(choice.toLowerCase()) && /^(?:$|[.,;…])/.test(from.slice(choice.length));
    });
function answersNamed(title, now = Date.now()) {
  const [, tags, words] = TAGGED.exec(title) ?? [],
    me = tags && process.env.HC_TERMINAL_ID && myTerminal();
  if (!me) return null;
  let open;
  try {
    open = questionsNow();
  } catch {
    return null;
  } // The decision is still logged, and its question stays asked.
  const before = lately(),
    named = [...tags.matchAll(/([A-Z]{0,2}\d{1,4})([a-z])?/gi)].map(([tag, id, pick]) => [
      tag,
      id,
      pick?.toLowerCase(),
    ]);
  const answered = (ask) =>
    ask.kept?.sent ||
    ask.kept?.was ||
    ask.kept?.corrects ||
    ask.kept?.pick ||
    (!ask.kept?.returned &&
      (ask.kept?.note?.trim() ||
        before.some(
          (one) => one.key === ask.key && one.doc === (ask.path ?? "") && now - one.at < TAKEN_MS && isTo(one, ask),
        )));
  const found = named.flatMap(([, id, pick]) => {
    const asks = numbered(open, id, me),
      [ask] = asks,
      option = ask?.options.find((one) => one.letter === pick);
    if (
      asks.length !== 1 ||
      !option ||
      !says(words, optionWords(option)) ||
      answered(ask) ||
      isTaken(before, ask, ask.to === me.address ? toldTo(me) : undefined)
    )
      return [];
    return named.filter(([, other]) => other === id).length > 1 ? [] : [{ ask, pick, note: "" }];
  });
  return asAnswers(found, me, { marked: true });
}

function answer(args, now = Date.now()) {
  const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { note: { type: "string" }, doc: { type: "string" } },
    }),
    note = typed(values.note, "--note")?.trim() ?? "";
  if (!positionals.length) throw new Misuse("which question? like 20c, or 170 with a --note");
  const me = myTerminal();
  if (!me) throw new Misuse("answer needs the Herdr desktop app, whose sidebar the questions are in");
  const all = questionsNow(),
    open = all.filter((ask) => heardBy(me)(ask) || isNobodys(ask)),
    doc = values.doc ? path.resolve(values.doc).replaceAll("\\", "/") : null,
    before = doc ? [] : lately();
  const found = positionals.map((tag) => {
    const [, id, pick] = /^([A-Z]{0,2}\d+)([a-z])?$/i.exec(tag) ?? [],
      asks = id ? numbered(all, id, me, doc) : [],
      [ask] = asks;
    const others = id && all.some((one) => sameId(one, id) && !asks.includes(one)),
      taken = ask && (isNobodys(ask) ? isTaken(before, ask, toldTo(me)) : mayMeanAnother(before, ask, me, now));
    if (taken)
      throw new Misuse(
        `question ${id} was just answered in another doc, so for the one still open say which with --doc <path>`,
      );
    if (!asks.length && others && !doc)
      throw new Misuse(
        `more than one doc has a question ${id}, or another session asked it, so say which with --doc <path>`,
      );
    if (asks.length !== 1)
      throw new Misuse(
        asks.length
          ? `two open questions are number ${id}, so say which with --doc <path>`
          : `${tag} isn't an open question here${
              open.length
                ? `, those are ${open
                    .map((one) => one.id)
                    .filter(Boolean)
                    .join(", ")}`
                : ", and none is open"
            }`,
      );
    if (pick && !ask.options.some((option) => option.letter === pick.toLowerCase()))
      throw new Misuse(`${ask.id} has no choice ${pick}`);
    if (!pick && !note) throw new Misuse(`${tag} needs a letter, or their words in --note`);
    return { ask, pick: pick?.toLowerCase() ?? null, note };
  });
  const wrote = writeAnswers(found, me, now, { marked: true });
  console.log(wrote.length ? `Marked ${wrote.map((ask) => ask.id).join(", ")} answered.` : "Already marked.");
}

// What shipped at the times `during` takes, with the id of the session each is from and how many things such a session ever shipped.
export function shippedBy(lines, during) {
  const all = entriesOf(lines).filter((entry) => entry.kind === "shipped"),
    by = new Map(
      lines.filter((line) => (line.closed || line.merged) && line.session).map((line) => [line.id, line.session]),
    ),
    sessionOf = ({ id }) => by.get(id) ?? by.get(id.slice(0, -13)), // Work pushed after a pull request merged has the commit at the end of its id.
    its = Map.groupBy(all, sessionOf);
  return { shipped: all.filter(({ at }) => during(at)), sessionOf, many: (session) => its.get(session)?.length ?? 0 };
}

// What shipped on a day in a few numbers, for the retro. A session's cost is one thing's only when that's all it shipped, so
// the others are left out, and so is one with no price here, like OpenCode's.
const SPENT_DAYS = 3; // The day itself, and those before it that work on it can have begun on. What a session spent later is other work.
export function dayTimes(lines, day, projectsDir, now = Date.now()) {
  const { shipped, sessionOf, many } = shippedBy(lines, (at) => theDay(at) === day),
    tooks = shipped.map((entry) => entry.took).filter(Boolean);
  if (!shipped.length) return `Nothing shipped on ${day}.`;
  const ids = new Set(shipped.map(sessionOf).filter((id) => id && many(id) === 1)),
    end = Math.min(now, new Date(`${day}T00:00`).setHours(24 + STARTS) - 1);
  const costs = (ids.size ? spent({ projectsDir, days: SPENT_DAYS, now: end, ids }).bySession : [])
    .filter((one) => one.units && !one.unpricedTokens)
    .map((one) => one.units / UNITS_PER_DOLLAR)
    .sort((a, b) => a - b);
  const usual = usualOf(tooks),
    took =
      usual &&
      `usually live in ${duration(usual.usual)}, half of them in ${duration(usual.from)} to ${duration(usual.to)}`;
  const went = usual?.parts.map(({ says, share }) => `${says} ${Math.round(share * 100)}%`).join(", "),
    cost = costs.length > 0 && `usually $${middle(costs).toFixed(2)} each`;
  return [
    `${count(shipped.length, "thing")} shipped on ${day}`,
    `  Time: ${took ? `${took} (${tooks.length} have a time)` : "none has one"}`,
    went && `  Where the time went: ${went}`,
    `  Cost: ${cost ? `${cost} (${count(costs.length, "session")} that shipped one thing)` : "no session shipped one thing alone"}`,
    `For the trend line: ${[`shipped ${shipped.length}`, took, went, cost].filter(Boolean).join(" · ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

// ---- Today

const stateDir = (...names) => path.join(os.homedir(), ".local", "state", ...names);
const docsDir = () => path.join(os.homedir(), "docs"),
  todayFile = () => path.join(docsDir(), ...PAGE.split("/"));
// A link as the page has it, from its own folder, or none for a file outside the docs, which Docs can't open beside them.
function linkOn(link) {
  if (!link || /^https?:/i.test(link)) return link || null;
  const its = path.relative(path.join(os.homedir(), "docs"), link).replaceAll("\\", "/");
  return its && !its.startsWith("..") && !path.isAbsolute(its) ? `../${its}` : null;
}
// What the log, the requests and the open questions say of the day, as today.mjs takes it.
function factsNow(now) {
  const history = dayTexts(logDir()),
    lines = linesIn(history.slice(-RECENT)),
    answers = answersOf(lines),
    needing = needingDocs(),
    all = asksOf(lines, true),
    kept = all.filter(({ stands }) => stands !== "dropped"),
    asks = heardIn(kept, answers, needing);
  const isAnswered = (ask) =>
    ask.kept?.sent ||
    (!ask.kept?.returned &&
      answers.some((one) => one.key === ask.key && one.doc === (ask.path ?? "") && !one.back && isTo(one, ask)));
  const open = questionsNow().filter((ask) => !isAnswered(ask)),
    questions = open.filter(
      (ask, i) => open.findIndex((one) => one.path === ask.path && sameId(one, String(ask.id))) === i,
    ),
    // One the doc has other questions in is in the list by those.
    docs = (needing ?? []).filter(
      (doc) => !open.some((ask) => ask.path === doc.path) && doc.path !== slashed(todayFile()),
    ),
    items = [
      ...questions.map((ask) => ({ number: ask.id, path: ask.path, from: ask.who, onBoard: Boolean(ask.board) })),
      ...docs.map(({ path }) => ({ path })),
    ];
  const began = midnightOf(now),
    asRow = ({ title, links = [] }) => ({ title, link: links.map(linkOn).find(Boolean) }),
    newest = (some) => some.toSorted((a, b) => b.went - a.went);
  const waits = [
      ...questions.map((ask) => ({
        title: `${ask.id ? `${ask.id}. ` : ""}${ask.title}`,
        link: linkOn(ask.path),
      })),
      ...newest(uncarded(asks, items)).map(asRow),
      ...docs.map(({ title, path }) => ({ title, link: linkOn(path) })),
    ],
    working = newest(asks.filter(({ stands }) => stands === "working")),
    entries = entriesOf(lines),
    { stories, main } = storiesWith({ entries, asks: kept }),
    summaries = summariesOf(lines, now),
    few = summaries.get(theDay(now)),
    // After midnight it's said of the next date, and the page is still this one.
    said = [few, summaries.get(dayOf(now))]
      .filter((one) => one?.now && one.at >= dayFrom(now))
      .sort((a, b) => b.at - a.at)[0];
  const acts = actsIn(lines, asks),
    pulls = pullsKept(theDay(now));
  const failed = pulls?.failed ?? [];
  const day = dayTold({
    stories: stories.filter(({ at }) => at <= now),
    main,
    built: builtIn(
      lines.filter(({ closed, at }) => closed && at <= now),
      entries,
      began,
    ),
    pulls: Object.values(pulls?.hosts ?? {})
      .flat()
      .filter(({ repo }) => !leaves("", "", repo)),
    working: working.map(({ by }) => by),
    began,
    reportOf,
    pictureOf: (story) => pictureOf(story, docsDir()),
    linkOf: (story) => linkOf(story, docsDir()),
  });
  const shipped = shippedIn(entries.filter(({ at }) => at <= now)).map(({ entry }) => entry),
    planned = scheduleNow(),
    isHq = (flag) => fs.existsSync(stateDir("hq", flag)),
    coming = planned && comingOf(planned, { now, midnight: began }),
    // How long HQ's finished jobs took, which is what the order and sizes of what's next go by.
    work =
      planned &&
      workOf(planned, {
        took: tookIn(
          jobRows(ifThere(() => fs.readFileSync(stateDir("hq", "model-jobs.jsonl"), "utf8"), ""))
            .map((job) => JSON.stringify(job))
            .join("\n"),
        ),
        away: isHq("autopilot"),
        held: isHq("holding"),
      }),
    asLines = ({ lines, rest } = { lines: [], rest: [] }) => [
      ...lines.map(({ says, under }) => ({ title: under ? `${says}. ${under}` : says })),
      // One line for all of them, so the day itself stays near and a search still finds each.
      ...(rest.length ? [{ title: `And ${rest.length} more: ${rest.join("; ")}`, isWhole: true }] : []),
    ];
  return {
    acts,
    said,
    // Whether a doc had an answer since then, and asks nothing any more.
    isSettled: (since) => (file) =>
      answers.some(({ doc, at, back }) => !back && at > since && slashed(doc ?? "") === file) &&
      !open.some((ask) => ask.path === file),
    rest: asLines(coming?.today),
    tonight: asLines(coming?.tonight),
    later: asLines(coming?.later),
    better: (text) => betterOf(text, { day, asks: all, docs: docsDir() }),
    day: { ...day, ...(failed.length && { late: failed }) },
    waits,
    working: working.map(asRow),
    before: summaries.get(dayOf(dayFrom(now, -1)))?.recap,
    front: (before, here) =>
      frontOf({
        asks: [...asks, ...all.filter(({ stands }) => stands === "dropped")],
        // Open asks carry forward. Finished steps can be older than the days that supply the news.
        older: () => {
          const all = linesIn(history);
          return heardIn(asksOf(all, true), answersOf(all), needing);
        },
        // Plain sessions may only log what they shipped. Keep a written plan across unattended days.
        here:
          here ||
          acts.some((at) => at >= dayFrom(now) && at <= now) || // Still up at midnight is the day before.
          (!acts.length && !before?.next && stories.some(({ at }) => at >= began && at <= now)),
        stories,
        day: { groups: day.groups, counts: day.counts, more: day.more, ...(failed.length && { late: failed }) },
        hours: {
          ...hoursTold({ stories, main, shipped, acts, began, now }),
          ...(planned && { ahead: aheadOf(planned, { now, midnight: began }) }),
        },
        planned: work,
        shipped: shipped.map(({ at, title }) => ({ at, title })),
        working: working.map((ask) => ({ ...asRow(ask), by: ask.by, number: ask.number })),
        waits: waits.length,
        slept: sleptIn(acts, dayFrom(now), now),
        began,
        before: before && { ...before, title: summaries.get(before.day)?.recap?.theme ?? before.title },
        docs: docsDir(),
      }),
    // Whether the few words HQ said of today still say it, as Activity has it.
    says: Boolean(
      wordsOn(
        said ?? few,
        stories.filter(({ at }) => at >= began),
        true,
      ),
    ),
  };
}
// HQ's list of what's planned, or null where there is none, or it's half written.
const scheduleNow = () => scheduleIn(ifThere(() => fs.readFileSync(stateDir("hq", "schedule.json"), "utf8"), ""));
const slashed = (file) => file.replaceAll("\\", "/");
// The whole of what an entry's session said, or "" for one with none.
const reportOf = ({ report }) =>
  report ? ifThere(() => fs.readFileSync(path.join(logDir(), REPORTS, path.basename(report)), "utf8"), "") : "";
// What GitHub said last of the day's pull requests (pulls-today.mjs), or null.
const PULLS = () => stateDir("today", "pulls.json");
function pullsKept(day) {
  const kept = ifThere(() => JSON.parse(fs.readFileSync(PULLS(), "utf8")), null);
  return kept?.day === day ? kept : null;
}
// Asks again where that's a while ago. Two at once would only ask twice.
async function readPulls(now) {
  const day = theDay(now),
    had = pullsKept(day);
  // One that failed is asked again right away, as "Try again" on the page says.
  if (had && !had.failed && now - had.at < FRESH_MS) return;
  const found = await pullsToday({ day, began: midnightOf(now), now, had });
  fs.mkdirSync(path.dirname(PULLS()), { recursive: true });
  fs.writeFileSync(`${PULLS()}.${process.pid}`, JSON.stringify(found));
  replaceFile(`${PULLS()}.${process.pid}`, PULLS());
}
// When the person did something, as far as the log knows: they answered, asked, or pressed something on a request.
const actsIn = (lines, asks) =>
  [
    ...lines.filter((line) => line.answers?.length).map(({ at }) => at),
    ...asks.flatMap(({ asked, did, note }) => [asked, did, note?.at]),
  ].filter(Number.isFinite);
// Writes Today as it is `now`, with HQ's `words` in it when it gave some, and gives its text. One command at a time reads it and writes it.
function writeToday(now, words = null) {
  const facts = factsNow(now),
    file = todayFile(),
    isPast = ({ was, day }) => was && day !== theDay(now);
  // Before it's this one's turn, since git can take longer than a turn may.
  const before = pageAt(file, now);
  if (isPast(before)) saveDocs();
  const back = !before.was || isPast(before) ? keptOf(HISTORY(), theDay(now), COPIES()) : "";
  return alone(stateDir("today", "turn"), () => {
    const its = pageAt(file, now),
      { was, day, saved } = its;
    // The day before is only there to be read again from here on, so nothing is written over it that isn't kept for sure.
    if (isPast(its) && !isKept(HISTORY(), was)) keepDay(COPIES(), day, was);
    const starts = !was || isPast(its),
      isBefore = isPast(its) && day < theDay(now),
      // What's kept beside the words of this day so far, if it had any.
      mine = frontIn(starts ? back : was),
      saidAt = mine?.wrote?.[TLDR] ?? 0,
      kept = starts ? filled(back, facts, now) : filled(was, facts, now, saved),
      isNewer = facts.said?.at > saidAt && facts.said.now !== sumOf(kept)?.now,
      page = isNewer ? withSays(kept, facts.said.now) : kept,
      next = words === null ? page : withWords(page, words),
      catchUp = isBefore || (!starts && words !== null),
      opened = catchUp && sharedNote(OPENED_AWAY),
      written = catchUp ? keepNight(next, was, { now, saved, words, opened }) : next,
      wrote = wroteIn(written, was, now, saved, opened),
      // The day before leaves its headline and its picture as its page gives way to this one, and they stay for as long as this one does.
      previous = frontIn(isPast(its) && !isBefore ? back : was),
      before = isBefore ? beforeFrom(was, previous, day, headOf(was)?.title) : previous?.before,
      head = facts.says || words !== null ? headOf(written) : null,
      sums = words !== null && sumOf(words) ? now : isNewer ? facts.said.at : saidAt,
      away =
        wrote[AWAY] && awayOf(written, awayIn(facts.acts, wrote[AWAY], now), docsDir(), facts.isSettled(wrote[AWAY])),
      better = facts.better(written),
      text = withFront(written, {
        ...facts.front(before, !starts && previous?.here),
        ...(head && { says: head }),
        ...(away && { away }),
        ...(better && { better }),
        ...((sums > 0 || Object.keys(wrote).length > 0) && { wrote: { ...wrote, ...(sums > 0 && { [TLDR]: sums }) } }),
      });
    if (text !== was) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.new`, text);
      replaceFile(`${file}.new`, file);
    }
    return text;
  });
}
const HISTORY = () => stateDir("docs-history"),
  COPIES = () => stateDir("today", "kept");
function pageAt(file, now) {
  const was = ifThere(() => fs.readFileSync(file, "utf8"), ""),
    saved = was ? fs.statSync(file).mtimeMs : now;
  return { was, saved, day: pageDay(was, saved) };
}
function saveDocs() {
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL("docs-history.mjs", import.meta.url)), "save"], {
      windowsHide: true,
      timeout: 30_000,
      stdio: "ignore",
    });
  } catch {} // What it didn't keep gets a copy.
}
const NOTHING = Symbol("nothing to say"); // Which the command answers with a 1, as grep does.
function today(args, now = Date.now()) {
  const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { days: { type: "boolean" }, day: { type: "string" }, behind: { type: "boolean" } },
    }),
    [words, ...rest] = positionals;
  if (rest.length || (words !== undefined && words !== "-") || (words && (values.days || values.day || values.behind)))
    throw new Misuse("today takes your words from stdin, with a - after it");
  if (values.days)
    return console.log(JSON.stringify(daysKept(HISTORY(), now, COPIES()).map(({ day, title }) => ({ day, title }))));
  if (values.day !== undefined) {
    const day = dayAsked([values.day]),
      its = daysKept(HISTORY(), now, COPIES()).find((one) => one.day === day);
    if (!its) throw new Error(`there is no Today from ${day}`);
    const { recap } = summariesOf(linesIn(dayTexts(logDir())), now).get(day) ?? {};
    return console.log(slashed(writeDay(HISTORY(), its, stateDir("today"), path.dirname(todayFile()), recap)));
  }
  if (values.behind) {
    const day = theDay(now),
      offer = behindSays(factsNow(now).day, toldAt(day), clock);
    if (!offer) return NOTHING;
    console.log(offer.says.join("\n"));
    if (!isTrial() && offer.offered.length) {
      const file = OFFERED(),
        ids = [...new Set([...offeredAt(day), ...offer.offered])];
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify({ day, ids }));
      replaceFile(`${file}.${process.pid}`, file);
    }
    return;
  }
  if (isTrial()) return;
  if (!words) {
    writeToday(now);
    return console.log(slashed(todayFile()));
  }
  const gave = fs.readFileSync(0, "utf8");
  let text;
  try {
    text = writeToday(now, gave);
  } catch (err) {
    throw err instanceof TooMuch ? new Misuse(err.message) : err;
  }
  if (sumOf(gave)) keepTold(now);
  // Activity's top line has the same words, so nobody writes them twice. Said again, they hold for what went live since.
  const says = sumOf(text),
    day = theDay(now),
    had = summariesOf(linesIn(dayTexts(logDir()).slice(-RECENT)), now).get(day);
  if (says && (sumOf(gave) || had?.next !== says.next))
    append({ id: `summary-${newId(now)}`, day, summary: says }, now);
  isNew = false; // It's written already.
  console.log(slashed(todayFile()));
}
// Any days told as one.
function recap(args, now = Date.now()) {
  const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { all: { type: "boolean" }, page: { type: "boolean" }, open: { type: "boolean" } },
    }),
    days = rangeAsked(positionals, now);
  if (!days) throw new Misuse(`"${positionals.join(" ")}" isn't a week, a month or days up to today`);
  const lines = linesIn(dayTexts(logDir())),
    told = rangeOf(days, {
      lines,
      asks: heardIn(
        asksOf(lines, true).filter(({ stands }) => stands !== "dropped"),
        answersOf(lines),
        needingDocs(),
      ),
      reportOf,
      docs: docsDir(),
      page: todayFile(),
      history: HISTORY(),
      copies: COPIES(),
      now,
    });
  if (days.from < firstDay(now))
    console.error(`The log goes back to ${firstDay(now)}, so nothing before that is here.`);
  if (!values.page && !values.open)
    return console.log(rangeText(told, { ...(values.all && { most: Infinity }) }).trimEnd());
  const file = slashed(writeRange(told, stateDir("today"), now));
  console.log(file);
  if (values.open) showInHerdr(`read=${file}`);
}
// Moves what the person looks at.
const showInHerdr = (what) =>
  execFileSync("herdr-app", ["do", `tc-docs.${what}`], {
    timeout: 10_000,
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
// What was on Today as HQ last summed it up, so it's asked for new words by what happened since.
const TOLD_AT = () => stateDir("today", "told.json");
// A look can come well before a save. Only the commands printed that day count, even across several saves.
const OFFERED = () => stateDir("today", "offered.json");
function offeredAt(day) {
  const offer = ifThere(() => JSON.parse(fs.readFileSync(OFFERED(), "utf8")), null);
  return offer?.day === day ? offer.ids : [];
}
function toldAt(day) {
  const told = ifThere(() => JSON.parse(fs.readFileSync(TOLD_AT(), "utf8")), null);
  return told?.day === day ? told : null;
}
function keepTold(now) {
  const known = knownIn(factsNow(now).day, new Set(offeredAt(theDay(now))));
  fs.mkdirSync(path.dirname(TOLD_AT()), { recursive: true });
  fs.writeFileSync(TOLD_AT(), JSON.stringify({ day: theDay(now), at: now, known }));
}
// After a new line in the log. What the command was for is done by then, so whatever stops this is no failure of it, and the next one tries again.
function followToday() {
  if (!isNew || !fs.existsSync(path.join(os.homedir(), "docs"))) return;
  try {
    writeToday(Date.now());
  } catch (err) {
    console.error(`Today wasn't brought up to date: ${err.message}`);
  }
}

function dayAsked(positionals) {
  const [day = dayOf(Date.now()), ...rest] = positionals;
  if (rest.length || !/^\d{4}-\d\d-\d\d$/.test(day) || dayOf(Date.parse(`${day}T12:00`)) !== day)
    throw new Misuse(`"${positionals.join(" ")}" isn't a day like 2026-12-19`);
  return day;
}
const times = (args) =>
  console.log(
    dayTimes(
      linesIn(dayTexts(logDir())),
      dayAsked(parseArgs({ args, allowPositionals: true }).positionals),
      path.join(os.homedir(), ".claude", "projects"),
    ),
  );

function list(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { json: { type: "boolean" } },
  });
  const day = dayAsked(positionals),
    entries = entriesOn(day);
  // `more` has the answers in words already.
  if (values.json) return entries.forEach(({ answers, ...entry }) => console.log(JSON.stringify(entry)));
  if (!entries.length) return console.log(`Nothing in the log for ${day}.`);
  for (const entry of entries)
    console.log(
      `${clock(entry.at).padStart(7)}  ${kindOf(entry.kind).says.padEnd(10)}  ${entry.title}${entry.by ? `  (${entry.by})` : ""}`,
    );
}

// Finds what a few words mean in the log and the docs, and gives what `find` exits with.
function search(args) {
  const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        kind: { type: "string" },
        since: { type: "string" },
        most: { type: "string", default: String(MOST) },
        full: { type: "boolean" },
        json: { type: "boolean" },
        open: { type: "boolean" },
      },
    }),
    query = positionals.join(" "),
    { kind } = values,
    most = Number(values.most);
  if (!query.trim()) throw new Misuse("find what? a few words, or a number like 20c");
  if (kind !== undefined && !FIND_KINDS.includes(kind))
    throw new Misuse(`"${kind}" isn't a kind to find, use ${FIND_KINDS.join(", ")}`);
  if (!Number.isInteger(most) || most < 1) throw new Misuse(`--most takes a number from 1, not "${values.most}"`);
  const since = values.since === undefined ? 0 : Date.parse(`${dayAsked([values.since])}T00:00`);
  const missed = [];
  const all = [
    ...(kind === "doc" ? [] : inLog(linesIn(dayTexts(logDir())), needingDocs())),
    ...(!kind || kind === "doc" ? inDocs(os.homedir(), (file) => missed.push(file)) : []),
  ].filter((one) => one.at >= since && isKind(one, kind));
  const found = find(all, query),
    shown = found.slice(0, values.open ? 1 : most).map(asFound);
  if (missed.length)
    console.error(`Couldn't read ${missed[0]}${missed.length > 1 ? ` and ${missed.length - 1} more` : ""}.`);
  if (!found.length) {
    console.error(
      `Nothing found for "${query}"${kind ? ` of the kind ${kind}` : ""}${since ? ` since ${values.since}` : ""}.`,
    );
    return missed.length ? 2 : 1;
  }
  if (!found.some(({ whole }) => whole)) console.error("Nothing has all of these words, so these are the closest.");
  for (const one of shown) {
    const { near, more, rest, parts, opens, at, report, ...says } = one;
    if (values.json)
      console.log(
        JSON.stringify({
          ...says,
          at: new Date(at).toISOString(),
          ...(near && !parts && { near }),
          ...(more && { more }),
          ...(report && { report: path.join(logDir(), REPORTS, report).replaceAll("\\", "/") }),
          opens: `tc-docs.${opens}`,
        }),
      );
    else console.log(values.full ? wholeOf(one) : lineOf(one));
  }
  if (values.open) showInHerdr(shown[0].opens);
  else if (found.length > shown.length)
    console.error(`${found.length - shown.length} more: add a word, --kind or --since, or say --most.`);
  return 0;
}
// All there is of one thing found, its session's report too.
function wholeOf(one) {
  const report =
    one.report && ifThere(() => fs.readFileSync(path.join(logDir(), REPORTS, one.report), "utf8"), "").trim();
  return [
    `${`${one.kind} ${one.number ?? one.id ?? ""}`.trim()} | ${dayOf(one.at)} ${clock(one.at)}`,
    one.title,
    one.ended,
    one.kind === "request" && one.near && `In their words: ${one.near}`,
    one.kind === "answer" && one.more,
    one.rest,
    one.parts?.map(({ name, more }) => [`  ${name}`, ...more.map((line) => `    ${line}`)].join("\n")).join("\n"),
    one.by && `By ${one.by}`,
    ...(one.links ?? [one.link]),
    report && `Its whole report:\n${report}`,
    "",
  ]
    .filter((line, i, all) => line || i === all.length - 1)
    .join("\n");
}

// What is tried in a private window, which herdr-app/try.sh names like this, isn't work.
const isTrial = () => process.env.HC_SESSION?.startsWith("try-");
export function main(argv) {
  isNew = false;
  try {
    return run(argv);
  } finally {
    followToday();
  }
}
function run(argv) {
  const [part] = argv;
  try {
    if (asksHow(argv)) {
      console.log(helpOn(Object.hasOwn(USES, part) || Object.hasOwn(PROGRAMS, part) ? part : ""));
      return 0;
    }
    if (
      isTrial() &&
      ["add", "answer", "ask", "idea", "lane", "summary", "ended", "said", "close", "pushed", "merged"].includes(
        argv[0],
      )
    )
      return 0;
    if (argv[0] === "add") add(argv.slice(1));
    else if (part === "find") return search(argv.slice(1));
    else if (argv[0] === "times") times(argv.slice(1));
    else if (argv[0] === "answer") answer(argv.slice(1));
    else if (part === "ask") ask(argv.slice(1));
    else if (part === "idea") {
      if (argv.length === 1) idea([]);
      else withRequests(() => idea(argv.slice(1)));
    } else if (argv[0] === "lane") lane(argv.slice(1));
    else if (argv[0] === "summary") summary(argv.slice(1));
    else if (argv[0] === "today" && argv[1] === "--pulls") {
      if (argv.length > 2) throw new Misuse("--pulls goes alone");
      // The page is written either way, since the log has news that GitHub doesn't.
      return isTrial()
        ? 0
        : readPulls(Date.now())
            .catch((err) => console.error(`activity: GitHub wasn't read: ${err.message}`))
            .then(() => run(["today"]));
    } else if (argv[0] === "today") {
      if (today(argv.slice(1)) === NOTHING) return 1;
    } else if (part === "recap") recap(argv.slice(1));
    else if (argv[0] === "ended") ended(argv.slice(1));
    else if (argv[0] === "said") said(fs.readFileSync(0, "utf8"));
    else if (argv[0] === "close") close(fs.readFileSync(0, "utf8"));
    else if (argv[0] === "pushed") pushed(argv.slice(1));
    else if (argv[0] === "merged") merged(argv.slice(1));
    else list(argv);
    return 0;
  } catch (err) {
    const misuse = err instanceof Misuse || err.code?.startsWith("ERR_PARSE_ARGS");
    console.error(`activity: ${err.message}${misuse ? `\n${USAGE}` : ""}`);
    return misuse ? 64 : part === "find" ? 2 : 1; // Its 1 says that nothing was found.
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
