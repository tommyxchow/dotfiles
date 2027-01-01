#!/usr/bin/env node
// For retro: how well a day's work turned out, in six numbers that judge the setup and never the person. In each, lower is better.
//
//   node better.mjs [2026-12-24]                                that day's, which one to work on, and whether earlier changes helped
//   node better.mjs again [day]                                 that day's ten likeliest requests to be a finished one back, to judge by hand
//   node better.mjs lessons [day]                               what the week up to that day taught, by topic, to read
//   node better.mjs change <number> <commit> <plain line>       notes a change that should bring a number down
//   node better.mjs rule <commit> <times> <pattern> <plain line>  notes a rule or check that should stop what the pattern finds in the
//                                                               digest's rows (tracesOf in day.mjs), and how often that day had it
//
// It keeps a line for each day, change and rule in ~/.local/state/retro/better.jsonl. day.mjs adds what the rules' patterns found.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { shippedBy } from "../../../../bin/activity.mjs";
import { UNITS_PER_DOLLAR, report as spent } from "../../../../bin/token-spend.mjs";
import { answersOf, asksOf } from "../../../../herdr-app/shared/activity.js";
import { lengthOf } from "../../../../herdr-app/shared/ship-times.js";
import { listTranscripts } from "../hq/transcripts.mjs";
import { dayName, localDay, logLines } from "./day.mjs";
import { STATE, add, foundBy, readKept } from "./kept.mjs";
import { looksFrom } from "./overkill.mjs";

const DAY = 86400_000,
  BACK_DAYS = 14, // Brought up again this long after it was finished, a request is new.
  USUAL_DAYS = 7,
  TRIAL_DAYS = 14,
  SETTLES = 3; // How many days with enough to say it takes to judge a change.

// `over` is where a number is bad by itself, set from 12/20 to 12/25. `least` is how many it takes to say anything, and `step` the smallest
// difference between days that's more than chance.
export const NUMBERS = [
  {
    id: "picks",
    over: 85,
    step: 8,
    unit: "%",
    least: 8,
    says: "of the questions got the recommended pick right away, so many needn't have waited for an answer",
  },
  { id: "came-back", over: 5, step: 2, unit: "%", least: 20, says: "of the requests were a finished one back" },
  {
    id: "seen-first",
    over: 50,
    step: 15,
    unit: "%",
    least: 5,
    says: "of the flaws in a look were found by the user first",
  },
  {
    id: "cost",
    over: 20,
    step: 3,
    unit: "$",
    least: 5,
    says: "is what the usual thing that shipped used, at API prices",
  },
  // Before the two lanes (docs/decisions.md, 2026-12-31) it was 130 for all work.
  {
    id: "to-live",
    over: 60,
    step: 15,
    unit: " min",
    least: 5,
    says: "is the usual time from an ask to live for quick work",
  },
  {
    id: "rules",
    over: 25,
    step: 15,
    unit: "%",
    least: 3,
    says: "of the rules and checks on trial didn't stop what they're for",
  },
];
const numberOf = (id) => NUMBERS.find((one) => one.id === id);

const share = (part, all) => (all ? Math.round((part / all) * 100) : 0),
  middle = (all) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)],
  inside =
    ({ since, until }) =>
    (at) =>
      at >= since && at < until;

// What a question is about, by its words, the first that fits. One that `asks` is on the global ask list, so it's asked whatever is
// usually said.
export const KINDS = [
  {
    id: "taking away",
    asks: true,
    is: /\b(?:delete|remove|drop|uninstall|take\b.*\b(?:out|off)|close|end|stop|leave|go away|clean up)\b/i,
  },
  {
    id: "outside",
    asks: true,
    is: /\b(?:merge|buy|rent|pay|paid|spend|billing|subscri\w+|download|upgrade|packages?|dependenc\w+|migrat\w+|databases?|pull requests?|issues|cloudflare|dns|github|permission|may)\b/i,
  },
  { id: "going live", is: /\b(?:push|go(?:es)? live|put .*\b(?:live|on main)|live now|install)\b/i },
  { id: "a name", is: /\b(?:rename|call|called|names?)\b/i },
  {
    id: "a way to work",
    is: /\b(?:rules?|instructions?|agents? should|hq|sessions?|review|retro|tests?|skill|commits?|script)\b/i,
  },
  {
    id: "a look",
    is: /\b(?:looks?|card|icons?|colou?rs?|fonts?|light|sidebar|page|where does|how (?:does|do|wide|should)|which|what (?:does|stands|goes)|show|home|docs)\b/i,
  },
];
export const kindOf = (title) => KINDS.find(({ is }) => is.test(title))?.id ?? "the rest";

// A note that only names a choice, as "179a, yeah" and "Picked a" do, is that pick.
function pickIn({ id, pick, note }) {
  if (pick) return pick;
  const [, named, picked] = /^(?:(\d+[a-z])|picked ([a-z]))\b/i.exec(note.trim()) ?? [];
  if (picked) return picked.toLowerCase();
  return named && named.slice(0, -1) === id ? named.slice(-1).toLowerCase() : "";
}
// What the first answer to each question was: the recommended pick as it was, another choice, or sent back for more work. An answer from
// before 12/26 doesn't say what was recommended. It was choice a in 220 of the 221 whose doc or board still said, so a stands for it.
export function picks(answers, window) {
  const first = new Map();
  for (const one of answers) {
    if (/^R\d/i.test(one.id)) continue; // The retro's own, which HQ hands out.
    if (one.live) continue; // It was live already and stayed, so nothing waited on it. One changed away from still counts, as another choice.
    // HQ never uses a number twice, while a doc counts from 1 again.
    const key = /^\d{3,}$/.test(one.id) ? one.id : `${one.doc}|${one.id}|${one.title}`;
    if (!first.has(key)) first.set(key, one);
  }
  const kinds = {},
    sum = { of: 0, took: 0, other: 0, back: 0 };
  for (const one of [...first.values()].filter(({ at }) => inside(window)(at))) {
    const pick = pickIn(one),
      went = !pick ? "back" : pick === (one.rec || "a") ? "took" : "other",
      kind = (kinds[kindOf(one.title)] ??= { of: 0, took: 0, other: 0, back: 0 });
    for (const count of [sum, kind]) {
      count.of++;
      count[went]++;
    }
  }
  return { of: sum.of, value: share(sum.took, sum.of), other: sum.other, back: sum.back, kinds };
}

const FINISHED = ["live", "done"];
// Of the requests made that day, those that name a finished one they bring back. By the day it came back, so a day's number stays.
export function cameBack(asks, window) {
  const byNumber = new Map(asks.map((ask) => [ask.number, ask])),
    made = asks.filter(({ asked }) => inside(window)(asked)),
    back = made.filter(({ again, asked }) => {
      const old = byNumber.get(again);
      return old && asked - old.went <= BACK_DAYS * DAY;
    });
  return { of: made.length, value: share(back.length, made.length), which: back.map(({ number }) => number) };
}

const COMMON = new Set(
  "the and but for with its are was were been you your our this that these those too also when how what which why can could should would does did not yes one like just some any all more less make have has get got from than then there here they them their out about into only still want see let same new now work works each other every where who will over after before while again already thought".split(
    " ",
  ),
);
const wordsOf = ({ title, said = "" }) =>
  new Set(
    (`${title} ${said.slice(0, 300)}`.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])
      .filter((word) => !COMMON.has(word))
      .map((word) => word.replace(/(?:ing|ed|es|s)$/, "").slice(0, 7)),
  );
// The requests of that day with the finished ones before them that share the most rare words, the closest pairs first. Most are about something
// else, so it's a list to judge and never a count, and a short one: of 57 pairs on 12/25, two were real.
export function mayBeBack(asks, window, { least = 0.3, most = 2, pairs = 10 } = {}) {
  const all = asks.map((ask) => ({ ask, words: wordsOf(ask) })),
    seen = new Map();
  for (const { words } of all) for (const word of words) seen.set(word, (seen.get(word) ?? 0) + 1);
  const weight = (word) => Math.log((all.length + 1) / seen.get(word)) ** 2,
    size = (words) => Math.sqrt([...words].reduce((n, word) => n + weight(word), 0));
  return all
    .filter(({ ask }) => inside(window)(ask.asked) && !ask.again)
    .flatMap(({ ask, words }) =>
      all
        .filter(
          ({ ask: old }) =>
            FINISHED.includes(old.stands) &&
            old.number < ask.number &&
            old.went < ask.asked &&
            ask.asked - old.went <= BACK_DAYS * DAY,
        )
        .map(({ ask: old, words: its }) => ({
          ask,
          old,
          alike:
            [...words].filter((word) => its.has(word)).reduce((n, word) => n + weight(word), 0) /
            (size(words) * size(its) || 1),
        }))
        .filter(({ alike }) => alike >= least)
        .sort((a, b) => b.alike - a.alike)
        .slice(0, most),
    )
    .sort((a, b) => b.alike - a.alike)
    .slice(0, pairs);
}

// The pair the retro counts by hand, "look: we 9, user 2", on that day's line of its trend.
export function seenFirst(trend, day) {
  const line = trend.split("\n").findLast((one) => one.startsWith(`- ${day}`)),
    [, ours, theirs] = /\blook: we (\d+), user (\d+)\b/.exec(line ?? "")?.map(Number) ?? [];
  return ours === undefined ? null : { of: ours + theirs, value: share(theirs, ours + theirs) };
}

// What sort of change it was, by its commit's type. Its size isn't told, since a session's last push is often a small follow-up to big work.
const TYPES = { feat: "new", fix: "fix", perf: "faster" };
const typeOf = ({ change = "" }) => TYPES[/^(\w+)(?:\([^)]*\))?!?:/.exec(change)?.[1]] ?? "upkeep";
// `things` are { type, dollars, parts }, where `parts` is how many things its session shipped, so more than one is an even share.
export function costs(things) {
  const types = [...Map.groupBy(things, (one) => one.type)].map(([name, its]) => [
    name,
    [its.length, Math.round(middle(its.map(({ dollars }) => dollars)))],
  ]);
  return {
    of: things.length,
    value: things.length ? Math.round(middle(things.map(({ dollars }) => dollars))) : 0,
    shared: things.filter(({ parts }) => parts > 1).length,
    types: Object.fromEntries(types),
  };
}
const SPENT_DAYS = 3; // As `activity times` counts it.
function cost(lines, window, projectsDir) {
  const { shipped, sessionOf, many } = shippedBy(lines, inside(window)),
    ids = new Set(shipped.map(sessionOf).filter(Boolean));
  if (!ids.size) return costs([]);
  const used = new Map(
    spent({ projectsDir, days: SPENT_DAYS, now: Math.min(Date.now(), window.until - 1), ids })
      .bySession.filter((one) => one.units && !one.unpricedTokens)
      .map((one) => [one.id, one.units / UNITS_PER_DOLLAR]),
  );
  return costs(
    shipped
      .filter((entry) => used.has(sessionOf(entry)))
      .map((entry) => {
        const parts = many(sessionOf(entry));
        return {
          type: typeOf(entry),
          dollars: used.get(sessionOf(entry)) / parts,
          parts,
        };
      }),
  );
}

// `things` are { minutes, careful }, from the ask to live.
export function toLive(things) {
  const usual = (careful) => {
    const its = things.filter((one) => one.careful === careful).map(({ minutes }) => minutes);
    return { of: its.length, value: its.length ? Math.round(middle(its)) : 0 };
  };
  return { ...usual(false), careful: usual(true) };
}
// Look for overlaps across the whole session, even when the other job lands
// on a different day. Count each landing only on its own day.
export function landingTimes({ shipped, sessionOf }, window, projectsDir) {
  const during = inside(window),
    timed = shipped.filter(({ at, took }) => during(at) && took?.asked),
    sessions = new Set(timed.map(sessionOf)),
    careful = new Set(),
    ambiguous = new Set();
  if (!timed.length) return { ...toLive([]), omitted: 0 };
  const since = Math.min(...timed.map(({ took }) => took.asked.at)),
    jobs = Map.groupBy(
      shipped.filter((job) => job.took?.asked && sessions.has(sessionOf(job))),
      sessionOf,
    );
  for (const { file, id, main } of listTranscripts(projectsDir, since)) {
    if (main || !jobs.has(id)) continue;
    try {
      const { agentType } = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8"));
      if (agentType !== "reviewer-deep") continue;
      for (const { at } of looksFrom(file)) {
        const matches = jobs.get(id).filter(({ took }) => took.asked.at <= at && at < took.live.at);
        if (matches.length === 1) careful.add(matches[0]);
        else for (const job of matches) ambiguous.add(job);
      }
    } catch {} // A helper with no note of its kind is no reviewer.
  }
  const counted = timed.filter((job) => !ambiguous.has(job));
  return {
    ...toLive(counted.map((job) => ({ minutes: lengthOf(job.took) / 60_000, careful: careful.has(job) }))),
    omitted: timed.length - counted.length,
  };
}

// A rule's thing still happens when a day has at least half of what the day it was made had.
const stillHappens = (rule, n) => n > 0 && n >= rule.times / 2;
export function rules(kept, day) {
  const found = kept.findLast((one) => one.day === day && one.found)?.found;
  if (!found) return null;
  const tried = kept.filter((one) => one.rule && one.day < day && foundBy(one) in found),
    failed = tried.filter((one) => stillHappens(one, found[foundBy(one)]));
  return { of: tried.length, value: share(failed.length, tried.length) };
}

export function measure(day, window, { lines, kept, trend, projectsDir }) {
  const asks = asksOf(lines, true);
  return {
    picks: picks(answersOf(lines), window),
    "came-back": cameBack(asks, window),
    "seen-first": seenFirst(trend, day),
    cost: cost(lines, window, projectsDir),
    "to-live": landingTimes(
      shippedBy(lines, () => true),
      window,
      projectsDir,
    ),
    rules: rules(kept, day),
  };
}

const enough = (id, got) => Boolean(got) && got.of >= numberOf(id).least,
  daysOf = (kept, id, from, to) =>
    kept
      .filter((one) => one.numbers && one.day >= from && one.day < to && enough(id, one.numbers[id]))
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((one) => one.numbers[id].value),
  before = (day, n) => dayName(Date.parse(`${day}T12:00`) - n * DAY),
  put = (id, value) => (numberOf(id).unit === "$" ? `$${value}` : `${value}${numberOf(id).unit}`);

// Whether a change moved its number, by the usual of up to three days before it against the first three after it.
export function verdict(change, kept, day) {
  const after = daysOf(kept, change.change, before(change.day, -1), before(day, -1)).slice(0, SETTLES);
  if (after.length < SETTLES) return { says: "too early to tell" };
  const now = middle(after),
    helped = change.was - now >= numberOf(change.change).step;
  return { now, says: helped ? "helped" : "DIDN'T HELP, so take it back" };
}

// Trials that are over, by their commit's start. Their lines stay in the append-only history.
const SETTLED = [
  "e3efaaf", // The shorter chat, ended 12/27 (docs/decisions.md).
  "b6b20ee", // Shorter reviews for small changes, kept by the retros of 12/28 and 12/30.
  "2a94713", // HQ settles how sessions work by itself, kept by the same two.
];
const changesOnTrial = (kept, day) =>
  kept.filter((one) => one.change && one.day <= day && !SETTLED.some((start) => one.commit?.startsWith(start)));

// The number to work on: the furthest past its line, or past its usual, whichever is more, of those that have no change still too early to tell.
export function worst(day, numbers, kept) {
  const changes = changesOnTrial(kept, day);
  return NUMBERS.filter(
    ({ id }) =>
      enough(id, numbers[id]) &&
      !changes.some((one) => one.change === id && verdict(one, kept, day).says.startsWith("too early")),
  )
    .map(({ id, over, step }) => {
      const { value } = numbers[id],
        week = daysOf(kept, id, before(day, USUAL_DAYS), day),
        usual = week.length ? middle(week) : null;
      return {
        id,
        usual,
        far: Math.max(value / over, usual !== null && value - usual >= step ? value / Math.max(usual, step) : 0),
      };
    })
    .sort((a, b) => b.far - a.far)
    .find(({ far }) => far > 1);
}

function inWords(day, numbers, kept) {
  const better = [],
    worse = [];
  let compared = 0;
  for (const { id, step } of NUMBERS) {
    const week = enough(id, numbers[id]) ? daysOf(kept, id, before(day, USUAL_DAYS), day) : [];
    if (week.length < SETTLES) continue;
    compared++;
    const usual = middle(week),
      { value } = numbers[id];
    if (usual - value >= step) better.push(id);
    else if (value - usual >= step) worse.push(id);
  }
  if (!compared) return "Too few days before it to compare with.";
  if (!better.length && !worse.length) return "About the same as the week before, as far as these can tell.";
  return `${[better.length && `Better than the week before on ${better.join(", ")}`, worse.length && `${better.length ? "worse" : "Worse than the week before"} on ${worse.join(", ")}`].filter(Boolean).join("; ")}.`;
}

export function report(day, numbers, kept) {
  const out = [`How well ${day} turned out. ${inWords(day, numbers, kept)}`];
  for (const { id, over, says, least } of NUMBERS) {
    const got = numbers[id],
      week = daysOf(kept, id, before(day, USUAL_DAYS), day);
    if (!enough(id, got)) {
      out.push(`  few   ${id}: ${got ? `too few to say (${got.of} of ${least})` : "not counted that day"}`);
      continue;
    }
    out.push(
      `  ${got.value > over ? "OVER" : "ok  "}  ${id}: ${put(id, got.value)} ${says} (${got.of} counted${week.length ? `, usually ${put(id, middle(week))}` : ""}), and past ${put(id, over)} is bad`,
    );
  }
  const live = numbers["to-live"],
    slow = live?.careful;
  if (slow?.of) out.push(`        Careful work: ${slow.value} min from the ask to live (${slow.of})`);
  if (live?.omitted != null) {
    const total = live.of + slow.of + live.omitted,
      why = live.omitted ? " because a deep review matched multiple jobs" : "";
    if (total) out.push(`        Left out ${live.omitted} of ${total} ${total === 1 ? "landing" : "landings"}${why}.`);
  }
  const pick = worst(day, numbers, kept);
  out.push(
    "",
    pick
      ? `Work on: ${pick.id}`
      : "Work on: none, since each is within its line and near its usual, or has a change that's too new",
  );

  // A week's questions, since a day has a few of each kind.
  const week = [
      ...kept
        .filter((one) => one.numbers && one.day > before(day, USUAL_DAYS) && one.day < day)
        .map((one) => one.numbers),
      numbers,
    ],
    kinds = {};
  for (const { picks: got } of week)
    for (const [name, its] of Object.entries(got?.kinds ?? {})) {
      const sum = (kinds[name] ??= { of: 0, took: 0, other: 0, back: 0 });
      for (const key of Object.keys(sum)) sum[key] += its[key];
    }
  const rows = Object.entries(kinds).sort(([, a], [, b]) => b.of - a.of);
  if (rows.length) out.push("", "Questions of the last 7 days by kind");
  for (const [name, { of, took, other, back }] of rows)
    out.push(
      `  ${name}: ${of} asked, ${took} took the pick, ${other} chose another, ${back} sent back${KINDS.find(({ id }) => id === name)?.asks ? " (on the ask list, so still asked)" : name !== "the rest" && of >= 10 && share(took, of) >= 95 ? " <- BUILD THESE WITHOUT ASKING" : ""}`,
    );
  if (numbers.cost?.of) {
    const listed = (group) =>
      Object.entries(group)
        .map(([name, [n, usual]]) => `${name} $${usual} (${n})`)
        .join(", ");
    out.push("", `Cost by kind: ${listed(numbers.cost.types)}`);
    if (numbers.cost.shared)
      out.push(
        `  ${numbers.cost.shared} of these shared a session, so theirs is an even share and not what each used.`,
      );
  }
  const changes = changesOnTrial(kept, day);
  if (changes.length) out.push("", "Changes on trial");
  for (const one of changes) {
    const { now, says } = verdict(one, kept, day);
    out.push(
      `  ${one.day} ${one.change} (${one.commit}): ${put(one.change, one.was)} then${now === undefined ? "" : `, ${put(one.change, now)} after`}, ${says}. ${one.says}`,
    );
  }
  const tried = kept.filter((one) => one.rule && one.day < day);
  if (tried.length) out.push("", "Rules and checks on trial");
  for (const rule of tried) {
    const counts = kept
        .filter((one) => one.found && one.day > rule.day && one.day <= day && foundBy(rule) in one.found)
        .map((one) => one.found[foundBy(rule)]),
      failed = counts.filter((n) => stillHappens(rule, n)).length,
      isOver = Date.parse(day) - Date.parse(rule.day) >= TRIAL_DAYS * DAY,
      went = !counts.length
        ? "too early to tell"
        : failed * 2 < counts.length
          ? "held"
          : isOver
            ? "NEVER HELPED, so take it out"
            : "HASN'T HELPED YET";
    out.push(
      `  ${rule.day} (${rule.rule}): ${rule.times} that day, then ${counts.join(", ") || "none counted"}: ${went}. ${rule.says}`,
    );
  }
  return out.join("\n");
}

// The first that fits.
const TOPICS = [
  ["Testing", /\b(?:tests?|tested|testing|checks?)\b/i],
  ["Speed", /\b(?:slow|fast|faster|speed|ms|seconds?|memory|frames?|lag)\b/i],
  ["Looks", /\b(?:look|looks|light|color|colou?r|font|draws?|drawn|picture|page|screen|motion|scene)\b/i],
  ["Working with agents", /\b(?:agents?|sessions?|rules?|prompt|instructions?|model)\b/i],
  ["Windows and Mac", /\b(?:windows|mac|linux|macos)\b/i],
];
const topicOf = (words) => TOPICS.find(([, is]) => is.test(words))?.[0] ?? "Everything else";
// A doc's lessons, each a paragraph that opens with "Worth knowing:", or an item of the list in it.
export const lessonsIn = (text) =>
  text
    .replace(/\r/g, "")
    .split(/\n\s*\n/)
    .flatMap((part) => (/^\*\*Worth knowing:\*\*\s*([\s\S]+)/.exec(part.trim())?.[1] ?? "").split(/^[-*] /m))
    .map((words) => words.replace(/\s+/g, " ").trim())
    .filter(Boolean);
// The learn log's, each a line of a list under a heading with its day.
export const learnedIn = (text, { since, until }) =>
  text
    .replace(/\r/g, "")
    .split(/^(?=## )/m)
    .filter((part) => {
      const at = Date.parse(`${/^## (\d{4}-\d\d-\d\d)\b/.exec(part)?.[1]}T12:00`);
      return at >= since && at < until;
    })
    .flatMap((part) => [...part.matchAll(/^[-*] (.+)$/gm)].map(([, words]) => words.trim()));
function lessons(window) {
  const week = { since: window.until - USUAL_DAYS * DAY, until: window.until },
    docs = path.join(os.homedir(), "docs"),
    read = (file) => {
      try {
        return fs.readFileSync(file, "utf8");
      } catch {
        return "";
      }
    };
  // The docs that had such a line written that week, by the versions kept of them.
  const { stdout } = spawnSync(
    "git",
    [
      "-C",
      docs,
      "-c",
      "core.quotePath=false",
      "log",
      "-G",
      "^\\*\\*Worth knowing:",
      "--name-only",
      "--format=",
      `--since=@${Math.floor(week.since / 1000)}`,
      `--until=@${Math.floor(week.until / 1000)}`,
      "--",
      "*.md",
    ],
    { encoding: "utf8", maxBuffer: 1 << 27 },
  );
  const files = [...new Set((stdout ?? "").split("\n").filter(Boolean))],
    all = [
      ...files.flatMap((file) => lessonsIn(read(path.join(docs, file))).map((words) => `${words} (${file})`)),
      ...learnedIn(read(path.join(os.homedir(), "learning", "log.md")), week),
    ];
  return Map.groupBy([...new Set(all)], topicOf);
}

const USAGE = `usage: better.mjs [again | lessons] [YYYY-MM-DD]
       better.mjs change <${NUMBERS.map(({ id }) => id).join(" | ")}> <commit> <plain line>
       better.mjs rule <commit> <times> <pattern> <plain line>`;
function main([first, ...rest]) {
  const wrong = () => {
    console.error(USAGE);
    return 2;
  };
  if (first === "change") {
    const [id, commit, ...says] = rest,
      today = dayName(Date.now());
    if (!numberOf(id) || !commit || !says.length) return wrong();
    const was = middle(daysOf(readKept(), id, "", today).slice(-SETTLES));
    if (was === undefined) {
      console.error(
        `better.mjs: no day before today counted enough of ${id}, so nothing could say if this helped. Not noted.`,
      );
      return 1;
    }
    add({ day: today, change: id, was, commit, says: says.join(" ") });
    return 0;
  }
  if (first === "rule") {
    const [commit, times, pattern, ...says] = rest;
    if (!commit || !(Number(times) > 0) || !pattern || !says.length) return wrong();
    try {
      new RegExp(pattern);
    } catch (err) {
      console.error(err.message);
      return 2;
    }
    add({ day: dayName(Date.now()), rule: commit, times: Number(times), pattern, says: says.join(" ") });
    return 0;
  }
  const part = ["again", "lessons"].includes(first) ? first : null,
    [asked, ...more] = part ? rest : [first, ...rest].filter(Boolean),
    window = localDay(asked);
  if (!window || more.length) return wrong();
  if (part === "lessons") {
    for (const [topic, all] of lessons(window)) console.log([topic, ...all.map((words) => `  - ${words}`)].join("\n"));
    return 0;
  }
  const lines = logLines(),
    day = dayName(window.since);
  if (part === "again") {
    console.log(
      "The ten closest pairs of a new request and a finished one it may bring back. Mark a real one with: activity ask <new> --again <old>",
    );
    for (const { ask, old } of mayBeBack(asksOf(lines), window))
      console.log(`  ${ask.number} ${ask.title}\n      ${old.number} ${old.title}`);
    return 0;
  }
  let trend = "";
  try {
    trend = fs.readFileSync(path.join(STATE, "trend.md"), "utf8");
  } catch {}
  const numbers = measure(day, window, {
    lines,
    kept: readKept(),
    trend,
    projectsDir: path.join(os.homedir(), ".claude", "projects"),
  });
  add({ day, numbers });
  console.log(report(day, numbers, readKept()));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  process.exitCode = main(process.argv.slice(2));
