#!/usr/bin/env node
// slow-steps: which step of the work got slower than usual today, so it's fixed that day and not days later.
//
//   slow-steps                     what is slow today, whoever was told
//   slow-steps look [all]          only what nobody was told yet, for HQ's wait, or with `all` everything, as now told
//   slow-steps note <step> <sec>   a tool says how long it took. With no HQ running it prints what is slow and new
//   slow-steps ci <host/owner/repo>   the same for a repo's CI, whose times GitHub keeps
//   slow-steps week [YYYY-MM-DD]   each step that week beside the week before, for the retro
//
// Where the times come from: CI from GitHub, finished work that waits from the activity log, and the rest from lines the
// tools add to ~/.local/state/slow-steps/<month>, each "<seconds since 1970> <seconds it took> <step>". A hook adds one only
// when it took three seconds or more, since that costs it nothing on any other day. What sessions wait for is counted from their
// transcripts (waits.mjs), as a share of all their time in commands, since a busier day has more of everything.
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { landingOf, partsOf } from "../herdr-app/shared/ship-times.js";
import { allEntries } from "./activity.mjs";
import { replaceFile } from "./replace-file.mjs";
import { waitedDays } from "./waits.mjs";

const MINUTE = 60_000,
  DAY = 86400_000;
const DIR = path.join(os.homedir(), ".local", "state", "slow-steps");
// `most` is the minutes a step should take at the very most, so one that was always slow is told of too, and `lost` how many
// it has to lose in a day before anyone hears. `varies` marks a step whose time depends on what changed, so only its most counts. Set from 12/13 to 12/23, so a normal day is quiet.
export const LIMITS = {
  ci: { most: 10, lost: 60 },
  "waiting to go live": { most: 20, lost: 120, says: "Finished work waiting to go live" },
  // Half of 38 landings on 12/24 took 20 minutes or less, with one to three review rounds in each.
  landing: { most: 30, lost: 120, says: "Finished work, from its first final review to live" },
  tests: { most: 3, lost: 30, varies: true, says: "The tests that cover a change, before its push" },
  install: { most: 1, lost: 20, says: "The installer" },
  hooks: { most: 0.05, lost: 15, says: "Hooks that took 3 seconds or more" },
};
const OTHER = { most: 5, lost: 30 };
// The most of a day's time in commands that may go to each kind of waiting, in percent. On 12/24 they were 20, 10, 4 and 3.
const WAITS = { "a job they started": 14, "a private Herdr window": 5, "CI or a push": 5, "something else": 5 };
const WAITING = "waiting for ",
  WAIT_LOST = 60,
  FULL_DAY = 5 * 3600; // Under this many seconds in commands, a day says little.
const FEWEST = 5,
  LATEST = 8,
  SLOWER = 1.4,
  BACK = 7;
const RETELL = 3 * DAY; // A slow step nobody fixed is told of again.
export const limitOf = (step) =>
  step.startsWith(WAITING)
    ? { most: WAITS[step.slice(WAITING.length)] ?? 5, lost: WAIT_LOST, says: `Sessions ${step}` }
    : (LIMITS[step.startsWith("CI ") ? "ci" : step] ?? OTHER);

// A day runs from 5am, as the retro's does.
const dayStart = (at) => {
  const d = new Date(at - 5 * 3600_000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 5).getTime();
};
const daysBefore = (start, n) => {
  const d = new Date(start);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 5).getTime();
};
const middle = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};
const sum = (values) => values.reduce((n, one) => n + one, 0);

// `times` are { step, at, minutes }. The usual is the best day of the last week, so a step that gets a little slower each
// day can't make that its usual. How long it takes today goes by its latest runs, so one that was fixed goes quiet at once.
function today(now, times, waited = {}) {
  const today = dayStart(now),
    steps = waitsToday(today, waited);
  for (const [step, all] of Map.groupBy(
    times.filter(({ at }) => at <= now && at >= daysBefore(today, BACK)),
    ({ step }) => step,
  )) {
    const { most, varies } = limitOf(step),
      days = Map.groupBy(all, ({ at }) => dayStart(at)),
      minutes = (days.get(today) ?? []).toSorted((a, b) => a.at - b.at).map((one) => one.minutes);
    if (minutes.length < FEWEST) continue;
    const before = varies
      ? []
      : [...days]
          .filter(([day, ran]) => day < today && ran.length >= FEWEST)
          .map(([, ran]) => middle(ran.map((one) => one.minutes)));
    const usual = Math.min(most, ...before),
      took = middle(minutes.slice(-LATEST)),
      lost = sum(minutes.map((one) => Math.max(0, one - usual)));
    steps.push({ step, took, usual, lost, runs: minutes.length, known: before.includes(usual) });
  }
  return steps;
}
// The same for each kind of waiting, where `took` and `usual` are percent. `waited` is waitedDays', by day. The usual is the middle
// of the week's days here: one day can go without a kind, and its 0% would make every normal day slow.
function waitsToday(today, waited) {
  const share = ({ all, waits }, kind) => (100 * (waits[kind] ?? 0)) / all,
    day = waited[today];
  if (!day || day.all < FULL_DAY) return [];
  const before = Object.entries(waited)
    .filter(([at, { all }]) => Number(at) < today && Number(at) >= daysBefore(today, BACK) && all >= FULL_DAY)
    .map(([, one]) => one);
  return Object.keys(day.waits).map((kind) => {
    const step = `${WAITING}${kind}`,
      shares = before.map((one) => share(one, kind)),
      usual = Math.min(limitOf(step).most, ...(shares.length ? [middle(shares)] : [])),
      took = share(day, kind);
    return {
      step,
      took,
      usual,
      lost: ((took - usual) / 100) * (day.all / 60),
      known: shares.includes(usual),
      share: true,
    };
  });
}
export const slowOn = (now, times, waited) =>
  today(now, times, waited)
    .filter(({ step, took, usual, lost }) => took >= usual * SLOWER && lost >= limitOf(step).lost)
    .sort((a, b) => b.lost - a.lost);
// Without the steps that took their usual time again on a later day, so one that gets slow once more is news.
export const stillTold = (told, now, times, waited) => {
  const fixed = new Set(
    today(now, times, waited)
      .filter(({ took, usual }) => took < usual * SLOWER)
      .map(({ step }) => step),
  );
  return Object.fromEntries(
    Object.entries(told).filter(([step, { at }]) => !fixed.has(step) || dayStart(at) === dayStart(now)),
  );
};
// What nobody heard yet: new, a lot slower again than on the day it was told, or told days ago and still slow.
export const unheard = (slow, told, now) =>
  slow.filter(
    ({ step, took }) =>
      !told[step] ||
      (dayStart(told[step].at) < dayStart(now) && (took >= told[step].took * SLOWER || now - told[step].at >= RETELL)),
  );

const length = (minutes) =>
  minutes < 1
    ? `${Math.round(minutes * 60)}s`
    : minutes < 60
      ? `${+minutes.toFixed(1)} min`
      : `${Math.floor(minutes / 60)}h ${Math.round(minutes % 60)}m`;
export const sayOf = ({ step, took, usual, lost, runs, known, share }) =>
  share
    ? `${limitOf(step).says}: ${Math.round(took)}% of their time in commands today, ${known ? "usually" : "and should be at most"} ${Math.round(usual)}%, so ${length(lost)} lost since 5am.`
    : `${limitOf(step).says ?? step}: ${length(took)} now, ${known ? "usually" : "and should be at most"} ${length(usual)}, so ${length(lost)} lost over ${runs} times since 5am.`;

// ---- where the times come from

const read = (file, none) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return none;
  }
};
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify(value));
  replaceFile(`${file}.${process.pid}`, file);
};
const monthOf = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const months = () => {
  try {
    return fs
      .readdirSync(DIR)
      .filter((name) => /^\d{4}-\d\d$/.test(name))
      .sort();
  } catch {
    return [];
  }
};
export const linesOf = (text) =>
  text
    .split("\n")
    .map((line) => /^(\d+) (\d+(?:\.\d+)?) (\S.*?)\s*$/.exec(line))
    .filter(Boolean)
    .map(([, at, seconds, step]) => ({ step, at: at * 1000, minutes: seconds / 60 }));
const noted = () =>
  months()
    .slice(-2)
    .flatMap((month) => linesOf(fs.readFileSync(path.join(DIR, month), "utf8")));
function note(step, seconds, now) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(path.join(DIR, monthOf(now)), `${Math.floor(now / 1000)} ${seconds} ${step}\n`);
  for (const old of months().slice(0, -3)) fs.rmSync(path.join(DIR, old), { force: true });
}
// What waited for a person isn't in either: that's no step to make faster.
export const waitsOf = (entries) =>
  entries
    .filter(({ kind, took }) => kind === "shipped" && took)
    .flatMap(({ at, took }) => {
      const landing = landingOf(took),
        waited = partsOf(took).find(({ id }) => id === "land")?.ms ?? 0;
      return [
        ...(took.ready ? [{ step: "waiting to go live", at, minutes: waited / MINUTE }] : []),
        ...(landing === null ? [] : [{ step: "landing", at, minutes: landing / MINUTE }]),
      ];
    });
const waits = () => {
  try {
    return waitsOf(allEntries());
  } catch {
    return [];
  }
};

// The repos pushed from here lately, each with its finished runs. GitHub is asked only for the runs since the last look.
const REPOS = path.join(DIR, "ci.json"),
  ASKED_AGAIN = 30 * MINUTE,
  OVERLAP = 3 * 3600_000,
  KEPT = 15 * DAY;
async function freshen(repos, now) {
  await Promise.all(
    Object.entries(repos)
      .filter(([, repo]) => now - (repo.looked ?? 0) >= ASKED_AGAIN && now - repo.pushed < BACK * DAY)
      .map(async ([name, repo]) => {
        const since =
          new Date(Math.max(repo.looked ? repo.looked - OVERLAP : 0, now - KEPT)).toISOString().slice(0, 19) + "Z";
        try {
          const { stdout } = await promisify(execFile)(
            "gh",
            [
              "run",
              "list",
              "-R",
              name,
              "--limit",
              "1000",
              "--created",
              `>=${since}`,
              "--json",
              "databaseId,workflowName,event,attempt,status,conclusion,createdAt,updatedAt",
            ],
            { timeout: 15_000, maxBuffer: 1 << 26, windowsHide: true },
          );
          repo.runs = {
            ...Object.fromEntries(Object.entries(repo.runs ?? {}).filter(([, [, at]]) => now - at < KEPT)),
            ...runsOf(JSON.parse(stdout)),
          };
          repo.looked = now;
        } catch {} // Offline or signed out: what is known already still counts.
      }),
  );
}
// Only a push or a pull request is waited for. One that failed can end early, and one started again has its first start.
export const runsOf = (runs) =>
  Object.fromEntries(
    runs
      .filter((run) => run.conclusion === "success" && run.attempt === 1 && /^(push|pull_request)/.test(run.event))
      .map((run) => [
        run.databaseId,
        [run.workflowName, Date.parse(run.createdAt), (Date.parse(run.updatedAt) - Date.parse(run.createdAt)) / MINUTE],
      ]),
  );
const ciTimes = (repos) =>
  Object.entries(repos).flatMap(([name, { runs = {} }]) =>
    Object.values(runs).map(([workflow, at, minutes]) => ({
      step: `CI ${workflow} on ${name.replace(/^github\.com\//, "")}`,
      at,
      minutes,
    })),
  );

function pushed(repo, now) {
  const repos = read(REPOS, {});
  write(REPOS, { ...repos, [repo]: { ...repos[repo], pushed: now } });
}
async function allTimes(now) {
  const repos = read(REPOS, {}),
    before = JSON.stringify(repos);
  await freshen(repos, now);
  if (JSON.stringify(repos) !== before) write(REPOS, repos);
  return [...ciTimes(repos), ...waits(), ...noted()];
}

// What the sessions waited for, by day. It reads what was added to their transcripts since the last look, so a tool never asks it.
const waitedFor = (now) => {
  try {
    return waitedDays({
      cache: path.join(DIR, "waits.json"),
      since: daysBefore(dayStart(now), 13),
      first: dayStart(now),
      dayStart,
    });
  } catch {
    return {};
  }
};
const asTimes = (waited) =>
  Object.entries(waited).flatMap(([day, { waits }]) =>
    Object.entries(waits).map(([kind, seconds]) => ({
      step: `${WAITING}${kind}`,
      at: Number(day),
      minutes: seconds / 60,
    })),
  );

// ---- who hears it

const TOLD = path.join(DIR, "told.json");
function hqRuns() {
  if (!process.env.HC_TERMINAL_ID) return false;
  try {
    return (
      JSON.parse(
        execFileSync("hc", ["ls", "--label", "tc.agent=hq", "--json"], {
          encoding: "utf8",
          timeout: 5000,
          windowsHide: true,
          stdio: ["ignore", "pipe", "ignore"],
        }),
      ).terminals.length > 0
    );
  } catch {
    return false;
  }
}
function tell(slow, now, times, waited) {
  const before = read(TOLD, {}),
    told = stillTold(before, now, times, waited),
    fresh = unheard(slow, told, now);
  const after = { ...told, ...Object.fromEntries(fresh.map(({ step, took }) => [step, { at: now, took }])) };
  if (JSON.stringify(after) !== JSON.stringify(before)) write(TOLD, after);
  return fresh;
}

export function week(times, end) {
  const from = daysBefore(end, 6),
    ago = daysBefore(end, 13),
    until = daysBefore(end, -1),
    rows = [];
  for (const [step, all] of Map.groupBy(
    times.filter(({ at }) => at >= ago && at < until),
    ({ step }) => step,
  )) {
    const now = all.filter(({ at }) => at >= from).map(({ minutes }) => minutes),
      then = all.filter(({ at }) => at < from).map(({ minutes }) => minutes);
    if (now.length)
      rows.push([
        sum(now),
        `${limitOf(step).says ?? step}: ${length(sum(now))} in ${now.length}${step.startsWith(WAITING) ? " days" : ""}, usually ${length(middle(now))}, ${then.length ? `and ${length(middle(then))} the week before` : "with nothing from the week before"}`,
      ]);
  }
  return rows.sort(([a], [b]) => b - a).map(([, line]) => line);
}

const USAGE = "usage: slow-steps [look [all] | note <step> <seconds> | ci <host/owner/repo> | week [YYYY-MM-DD]]";
async function main([what, ...args], now = Date.now()) {
  // What is tried in a private window, which herdr-app/try.sh names like this, isn't work.
  if (process.env.HC_SESSION?.startsWith("try-")) return 0;
  if (what === "note" && args.length === 2 && args[0].trim() && /^\d+(\.\d+)?$/.test(args[1]))
    note(args[0], args[1], now);
  else if (what === "week" && args.length < 2 && (!args[0] || Date.parse(`${args[0]}T12:00`))) {
    const lines = week(
      [...(await allTimes(now)), ...asTimes(waitedFor(now))],
      dayStart(args[0] ? new Date(`${args[0]}T12:00`).getTime() : now),
    );
    console.log(lines.join("\n") || "No step has a time that week.");
    return 0;
  } else if (what === "ci" && args.length === 1 && /^[^/\s]+\/[^/\s]+\/[^/\s]+$/.test(args[0])) pushed(args[0], now);
  else if (what === undefined ? args.length : what !== "look" || (args.length && args.join() !== "all")) {
    console.error(USAGE);
    return 64;
  }
  const tool = what === "note" || what === "ci";
  // Under HQ its own wait hears it, so a worker has nothing to do with it.
  if (tool && hqRuns()) return 0;
  const times = await allTimes(now),
    waited = tool ? {} : waitedFor(now),
    slow = slowOn(now, times, waited),
    fresh = what ? tell(slow, now, times, waited) : [];
  for (const one of what && !args.includes("all") ? fresh : slow)
    console.log(!tool ? sayOf(one) : `Slower than usual: ${sayOf(one)} Tell the person, with a fix.`);
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  process.exitCode = await main(process.argv.slice(2));
