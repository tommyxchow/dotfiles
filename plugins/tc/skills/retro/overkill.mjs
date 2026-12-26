#!/usr/bin/env run-js
// For retro: what the day overdid, in numbers, each with the line past which it's overkill. Numbers it can't read are left out.
//
//   run-js overkill.mjs [2026-12-22]                         that day's numbers, and whether earlier cuts held
//   run-js overkill.mjs cut <number> <commit> <plain line>   notes a cut that went live, so later days check it
//
// It keeps both in ~/.local/state/retro/overkill.jsonl, a line each.
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { allEntries } from "../../../../bin/activity.mjs";
import { partsOf } from "../../../../herdr-app/shared/ship-times.js";
import { listTranscripts } from "../hq/watch.mjs";
import { dayName, localDay } from "./day.mjs";

const REPO = fileURLToPath(new URL("../../../..", import.meta.url));
const KEPT = path.join(os.homedir(), ".local", "state", "retro", "overkill.jsonl");
// A number that led to no cut in this many days goes, and its code with it.
const TRIAL_DAYS = 14;

// Each number, and the line it's overkill past, set from 12/15 to 12/22 so the days Tommy complained about are past it. `least` is how many it takes to say anything.
export const LINES = [
  { id: "waiting", over: 20, unit: "", says: "minutes the usual piece waited with nobody building it", least: 5 },
  { id: "tests", over: 85, unit: "", says: "lines of test for every 100 of code in dotfiles", least: 0 },
  { id: "test-growth", over: 90, unit: "", says: "lines of test added for every 100 of code that day", least: 500 },
  { id: "false-alarms", over: 50, unit: "%", says: "of the failed CI runs were no real bug", least: 3 },
  { id: "clean-reviews", over: 50, unit: "%", says: "of the reviews found nothing, or only small things", least: 5 },
  { id: "unread-docs", over: 50, unit: "%", says: "of the docs written for you that week were never opened", least: 5 },
];

const DAY = 86400_000,
  share = (part, all) => Math.round((part / all) * 100);
const git = (args, cwd = REPO) =>
  spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 1 << 28 }).stdout ?? "";
const isTest = (file) => /\.test\.(mjs|js|sh|ts|tsx)$/.test(file),
  isCode = (file) => /\.(mjs|js|sh|ts|tsx|css|html|jq)$/.test(file) || /^bin\/[^.]+$/.test(file);
const inside =
  ({ since, until }) =>
  (at) =>
    at >= since && at < until;

// When the commit a piece ended on was written, for one in this repo. One amended or rebased since is left out, since Git
// doesn't say which it was: an amend is more building, and a rebase isn't.
function wroteAt({ repo, links = [] }) {
  const sha = links.map((link) => /\/commit\/([0-9a-f]{40})$/.exec(link)?.[1]).find(Boolean);
  const [wrote, last] =
    repo === "dotfiles" && sha ? git(["log", "-1", "--format=%at %ct", sha]).split(" ").map(Number) : [];
  return last - wrote <= 60 ? wrote * 1000 : 0;
}
// The usual one's wait, since a piece left overnight would drown the rest in a sum. A worker that pushes by itself never
// says it's ready first, so its last commit stands for that.
export function waiting(entries, window, wrote = wroteAt) {
  const waits = entries
    .filter((one) => one.kind === "shipped" && one.took && inside(window)(one.at))
    .map((one) => {
      const { asked, started, ready, live } = one.took,
        at = ready ? 0 : wrote(one);
      return at >= (started ?? asked).at && at <= live.at ? { ...one.took, ready: { at } } : one.took;
    })
    .filter((took) => took.ready)
    .map(partsOf)
    .map((parts) => parts.filter(({ wait }) => wait).reduce((n, { ms }) => n + ms, 0))
    .sort((a, b) => a - b);
  return { of: waits.length, value: waits.length ? Math.round(waits[Math.floor(waits.length / 2)] / 60_000) : 0 };
}

// Lines of test and of code as main was when the day ended.
function tests({ until }) {
  const rev = git(["rev-list", "-1", `--before=@${Math.floor(until / 1000)}`, "origin/main"]).trim();
  const sums = { test: 0, code: 0 };
  for (const line of git(["grep", "-I", "-c", "", rev]).split("\n")) {
    const [, file, n] = /^[0-9a-f]+:(.*):(\d+)$/.exec(line) ?? [];
    if (file && isTest(file)) sums.test += +n;
    else if (file && isCode(file)) sums.code += +n;
  }
  return { of: sums.code, value: share(sums.test, sums.code) };
}
function growth({ since, until }) {
  const sums = { test: 0, code: 0 };
  let test = 0,
    code = false;
  // A commit that only takes tests out is a cut, and would hide what the rest of the day added.
  const add = () => {
    if (code || test > 0) sums.test += test;
    test = 0;
    code = false;
  };
  for (const line of git([
    "log",
    "origin/main",
    "--no-merges",
    "--numstat",
    "--format=%x01",
    `--since=@${Math.floor(since / 1000)}`,
    `--until=@${Math.floor(until / 1000)}`,
  ]).split("\n")) {
    if (line === "\x01") {
      add();
      continue;
    }
    const [added, gone, file] = line.split("\t");
    if (file && isTest(file)) test += added - gone || 0;
    else if (file && isCode(file)) {
      sums.code += added - gone || 0;
      code = true;
    }
  }
  add();
  return { of: sums.code, value: share(Math.max(0, sums.test), sums.code) };
}

// A failed run was a real bug when a job in it ran and failed. One with no machine wasn't, nor
// was one that passed when it ran again.
export function runsSay(runs) {
  const failed = runs.filter((run) => run.jobs),
    real = failed.filter((run) => run.conclusion !== "success" && run.jobs.some((job) => job.conclusion === "failure"));
  return { of: failed.length, value: failed.length ? share(failed.length - real.length, failed.length) : 0 };
}
async function ci({ since, until }) {
  const gh = async (...args) =>
      JSON.parse((await promisify(execFile)("gh", args, { cwd: REPO, timeout: 20_000, maxBuffer: 1 << 26 })).stdout),
    utc = (at) => new Date(at).toISOString().slice(0, 19) + "Z";
  const runs = await gh(
    "run",
    "list",
    "--limit",
    "300",
    "--created",
    `${utc(since)}..${utc(until)}`,
    "--json",
    "databaseId,conclusion,status,attempt",
  );
  // One still going has no answer yet.
  const ended = runs.filter((run) => run.status === "completed");
  return Promise.all(
    ended.map(async (run) =>
      run.conclusion === "failure" || run.conclusion === "timed_out" || run.attempt > 1
        ? { ...run, jobs: (await gh("run", "view", String(run.databaseId), "--json", "jobs")).jobs }
        : run,
    ),
  );
}

// The review skill opens a report with ❌ and a count, or with ✅ when nothing has to be fixed. One whose opening calls all
// it found small counts with those, unless it also names something bigger.
const LITTLE = "(?:small|minor|low)\\b";
const SMALL = new RegExp(
  `\\b\\d+ ${LITTLE}(?:[- ]severity)? issues?\\b|\\bissues?, (?:(?:both|all) )?${LITTLE}|\\b2 issues\\b.*\\bboth(?: of them)? are ${LITTLE}|\\ball(?: of them| \\w+)? are ${LITTLE}|\\b1 issue\\b.*\\bit(?:'s| is) ${LITTLE}`,
  "i",
);
export function foundNothing(report) {
  // One that opens with its depth, like "Quick review of 5da8866e1.", has its verdict after that.
  const verdict = report.replace(/^\W*(?:quick|deep) review[^\n✅❌]*/i, "").trim(),
    opening = verdict.split("\n")[0].slice(0, 300);
  return /^✅/.test(opening) || (SMALL.test(opening) && !/\b(?:medium|high|serious)\b/i.test(opening));
}
// Each time a reviewer read something: from the brief it got to the report it handed back. Its file opens with older lines
// from the session that started it, and one asked again later has the wait in between, so neither end of the file will do.
export function looksIn(lines) {
  const looks = [];
  let began = 0;
  for (const { type, timestamp, isMeta, origin, message } of lines) {
    const parts = [message?.content ?? []].flat(),
      at = Date.parse(timestamp);
    // A message to a reviewer that has already reported is marked as the harness's own, like the skill it loads, but names who sent it.
    const asked = type === "user" && (!isMeta || (origin && origin.kind !== "task-notification"));
    if (asked && !began && parts.some((part) => typeof part === "string" || part.type === "text")) began = at;
    const back = parts.find((part) => part.type === "tool_use" && part.name === "SubagentHandback");
    if (!back || !began) continue;
    looks.push({ report: String(Object.values(back.input ?? {})[0] ?? ""), at, minutes: (at - began) / 60_000 });
    began = 0;
  }
  return looks;
}
function reviews(window) {
  const during = inside(window),
    found = [],
    sessions = new Set();
  for (const { file, id, main } of listTranscripts(path.join(os.homedir(), ".claude", "projects"), window.since)) {
    if (main) continue;
    try {
      if (JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8")).agentType !== "reviewer")
        continue;
      const lines = fs
        .readFileSync(file, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      for (const look of looksIn(lines).filter(({ at }) => during(at))) {
        found.push({ clean: foundNothing(look.report), minutes: look.minutes });
        sessions.add(id);
      }
    } catch {}
  }
  const minutes = Math.round(found.reduce((n, look) => n + look.minutes, 0));
  return {
    of: found.length,
    value: found.length ? share(found.filter(({ clean }) => clean).length, found.length) : 0,
    more: `${minutes} minutes for ${found.length} in ${sessions.size} sessions, ${Math.round(minutes / sessions.size)} each`,
  };
}

// Docs saved in the week up to that day that say why Tommy has them, a day old at least, and not in the Docs tab's list of opened ones.
function unread({ until }) {
  const docs = path.join(os.homedir(), "docs"),
    opened =
      JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config", "herdr-app", "shared.json"), "utf8"))["tc.docs"]
        ?.opened ?? {};
  const has = new Set(Object.keys(opened).map((file) => file.replaceAll("\\", "/").toLowerCase()));
  const named = new Set(
    git(
      [
        "log",
        "--diff-filter=A",
        "--name-only",
        "--format=",
        `--since=@${Math.floor((until - 7 * DAY) / 1000)}`,
        `--until=@${Math.floor((until - DAY) / 1000)}`,
        "--",
        "*.md",
      ],
      docs,
    )
      .split("\n")
      .filter(Boolean),
  );
  const mine = [...named].filter((file) => {
    try {
      return /^\*\*Why you have this:\*\*/m.test(fs.readFileSync(path.join(docs, file), "utf8"));
    } catch {
      return false;
    }
  });
  const missed = mine.filter((file) => ![...has].some((one) => one.endsWith(file.toLowerCase())));
  return { of: mine.length, value: mine.length ? share(missed.length, mine.length) : 0 };
}

export async function measure(window, entries = allEntries()) {
  const said = {},
    put = async (id, get) => {
      try {
        said[id] = await get();
      } catch {}
    };
  await Promise.all([
    put("waiting", () => waiting(entries, window)),
    put("tests", () => tests(window)),
    put("test-growth", () => growth(window)),
    put("clean-reviews", () => reviews(window)),
    put("unread-docs", () => unread(window)),
    put("false-alarms", async () => runsSay(await ci(window))),
  ]);
  return said;
}

export const isOver = (line, got) => Boolean(got) && got.of >= line.least && got.value > line.over;
const lineOf = (id) => LINES.find((line) => line.id === id);

// `kept` is the file's lines: { day, numbers } and { day, cut, was, commit, says }.
export function report(day, said, kept) {
  const out = [`What was overdone on ${day}`];
  for (const line of LINES) {
    const got = said[line.id];
    if (!got) {
      out.push(`  ?     ${line.id}: couldn't be read`);
      continue;
    }
    if (got.of < line.least) {
      out.push(`  few   ${line.id}: too few to say (${got.of})`);
      continue;
    }
    out.push(
      `  ${isOver(line, got) ? "OVER" : "ok  "}  ${line.id}: ${got.value}${line.unit} ${line.says}, and past ${line.over}${line.unit} is overkill${got.more ? ` (${got.more})` : ""}`,
    );
  }
  // The day a cut was made is mostly from before it, and the docs are a week's.
  const early = ({ day: when, cut }) => Date.parse(day) - Date.parse(when) < (cut === "unread-docs" ? 8 : 1) * DAY;
  const cuts = kept.filter((one) => one.cut && one.day <= day);
  if (cuts.length) out.push("", "Earlier cuts");
  for (const one of cuts) {
    const { day: when, cut, was, commit, says } = one,
      line = lineOf(cut),
      now = said[cut];
    out.push(
      `  ${when} ${cut} (${commit}): ${was ?? "?"} then, ${early(one) ? "too early to tell" : now ? `${now.value} now, ${line && isOver(line, now) ? "DIDN'T HOLD" : "held"}` : "not read now"}. ${says}`,
    );
  }
  const first = kept
    .filter((one) => one.numbers)
    .map((one) => one.day)
    .sort()[0];
  const idle =
    first && Date.parse(day) - Date.parse(first) >= TRIAL_DAYS * DAY
      ? LINES.filter(({ id }) => !kept.some((one) => one.cut === id)).map(({ id }) => id)
      : [];
  if (idle.length)
    out.push("", `No cut in ${TRIAL_DAYS} days, so take it out of LINES with its code: ${idle.join(", ")}`);
  return out.join("\n");
}

const read = () => {
  try {
    return fs
      .readFileSync(KEPT, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
};
const write = (lines) => {
  fs.mkdirSync(path.dirname(KEPT), { recursive: true });
  fs.writeFileSync(`${KEPT}.new`, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
  fs.renameSync(`${KEPT}.new`, KEPT);
};

async function main([first, ...rest]) {
  const kept = read();
  if (first === "cut") {
    const [cut, commit, ...says] = rest,
      was = kept.filter((one) => one.numbers?.[cut] !== undefined).at(-1)?.numbers[cut];
    if (!lineOf(cut) || !commit || !says.length) {
      console.error(`usage: overkill.mjs cut <${LINES.map(({ id }) => id).join(" | ")}> <commit> <plain line>`);
      return 2;
    }
    write([...kept, { day: dayName(Date.now()), cut, was, commit, says: says.join(" ") }]);
    return 0;
  }
  const window = localDay(first);
  if (!window || rest.length) {
    console.error("usage: overkill.mjs [YYYY-MM-DD]");
    return 2;
  }
  const day = dayName(window.since),
    said = await measure(window);
  console.log(report(day, said, kept));
  const numbers = Object.fromEntries(Object.entries(said).map(([id, { value }]) => [id, value]));
  write([...read().filter((one) => !(one.numbers && one.day === day)), { day, numbers }]); // Read again, since a cut can be noted while it measures.
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  process.exitCode = await main(process.argv.slice(2));
