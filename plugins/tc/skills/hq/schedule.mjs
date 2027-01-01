#!/usr/bin/env node
// HQ's own calendar, and the one list of what's planned: ~/.local/state/hq/schedule.json. Today shows it, the Roadmap's lists are written from it, and
// `run` starts its work, so nothing about what's next is written twice. What's in it and how it's told is in herdr-app/shared/schedule.js.
//
//   schedule.mjs                             the whole list, what starts next, and what needs a look
//   schedule.mjs add <name> "<what they get>" [where] [waits] [--start <brief> <effort> <model> -- <start-worker.sh options>]
//   schedule.mjs add <name> "<what happens>" --at <time> [--daily] [--cron <id>] [--own]
//   schedule.mjs change <name> [--says "<words>"] [where] [waits] [--at <time>] [--cron <id>] [--why "<a few words>"] [--start …]
//                                            and --again, for one that has begun and has to start once more
//   both take                                [--note "<words only HQ sees, like what a reminder has it do>"]
//                                            [--alone | --not-alone]: nothing else on its repo's screens runs beside it, and `run` keeps its turn
//                                            [--ahead | --not-ahead]: first in the order, and started with every place taken, as long as
//                                            start-worker.sh finds room, for something broken or a quick change they're waiting to see
//                                            [--works-in <checkout> | --works-in nothing]: for one you start by hand, whose screens it's on, or none. Without
//                                            it that could be any, so it holds back what runs alone, and its time on Today comes late
//   schedule.mjs started|done|drop <name>    start-worker.sh and finished-workers.sh say the first two by themselves
//   schedule.mjs run                         starts today's work in its order as the computer has room, and tonight's from 6pm on or on autopilot,
//                                            and none while ~/.local/state/hq/holding is there. It reads the list again before each start.
//                                            Exit 0 with nothing left that can start by itself, 3 after six hours, and as start-worker.sh
//                                            did when that failed for another reason than room
//
// where:  --today (the default) | --tonight | --later, and --first or --before <name>
// waits:  --waits-you ["<for what>"] | --waits-job <name> ["<said as>"] | --waits-for "<what>" | --free
// time:   5pm, 1:18am (the next one there is), "tomorrow 9am", "2027-01-23 11:07am"
// --own keeps an appointment off Today and the Roadmap, for one only HQ has to know of. --why goes once the line starts.
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as rest } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { hold, replaceFile } from "../../../../bin/replace-file.mjs";
import { clock } from "../../../../herdr-app/shared/format.js";
import * as list from "../../../../herdr-app/shared/schedule.js";

const here = path.dirname(fileURLToPath(import.meta.url)),
  home = process.env.HOME || os.homedir(),
  state = path.join(home, ".local/state/hq"),
  FILE = path.join(state, "schedule.json"),
  ROADMAP = path.join(home, "docs/roadmap/plan.md"),
  // By its whole path, since a plain "bash" can be the one of Windows' own Linux.
  BASH = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
  LOOKS = 60_000,
  AGAIN = 45_000, // After a start that found no room.
  LONGEST = 6 * 60 * 60_000,
  TURN_MS = 5000;

class Usage extends Error {}
const usage = () =>
  fs
    .readFileSync(fileURLToPath(import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("//   ") || /^\/\/ (?:where|waits|time|--own)/.test(line))
    .map((line) => line.replace(/^\/\/ {0,3}/, ""))
    .join("\n");

function read() {
  let text;
  try {
    text = fs.readFileSync(FILE, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return list.EMPTY;
    throw error;
  }
  const its = list.scheduleIn(text);
  if (!its) throw new Error(`${FILE} can't be read as a list, so nothing was changed. Put it right by hand first`);
  return its;
}
// One command at a time reads it and writes it, so two that end together both count.
async function write(change) {
  const till = Date.now() + TURN_MS;
  let letGo;
  while (!(letGo = hold(`${FILE}.turn`))) {
    if (Date.now() > till)
      throw new Error("another command has had the schedule for five seconds, so nothing was changed");
    await rest(30);
  }
  try {
    const its = change(read());
    // What it couldn't read back would stop every command after this one.
    if (!list.scheduleIn(JSON.stringify(its)))
      throw new Error("that would leave a line with no words, so nothing was changed");
    fs.writeFileSync(`${FILE}.new`, `${JSON.stringify(its, null, 1)}\n`);
    replaceFile(`${FILE}.new`, FILE);
    toRoadmap(its); // Still in its turn, so an older list never goes over a newer one.
  } finally {
    letGo();
  }
}
// The Roadmap's lists, where it has the comments they go between.
function toRoadmap(its) {
  let text;
  try {
    text = fs.readFileSync(ROADMAP, "utf8");
  } catch {
    return;
  }
  const next = list.roadmapWith(text, its, Date.now());
  if (next === text) return;
  fs.writeFileSync(`${ROADMAP}.new`, next);
  replaceFile(`${ROADMAP}.new`, ROADMAP);
}
const toToday = () =>
  new Promise((done) =>
    execFile(
      process.execPath,
      [path.join(here, "../../../../bin/activity.mjs"), "today"],
      { windowsHide: true, timeout: 20_000 },
      (error, _out, said) => {
        if (error) console.error(`Today still shows the list from before: ${said.trim() || error.message}`);
        done();
      },
    ),
  );

// The names of what runs in Herdr, and how many of HQ's own work, or null when hc doesn't say.
const running = () =>
  new Promise((done) =>
    execFile("hc", ["ls", "--json"], { windowsHide: true, timeout: 20_000, maxBuffer: 1 << 26 }, (error, out) => {
      try {
        const all = JSON.parse(error ? "" : out).terminals.filter((one) => (one.state ?? "live") === "live");
        done({
          live: new Set(all.map(({ name }) => name).filter(Boolean)),
          busy: all.filter((one) => one.parent === process.env.HC_TERMINAL_ID && one.status === "working").length,
        });
      } catch {
        done(null);
      }
    }),
  );
// While HQ holds new work back for a usage limit (references/dispatch.md).
const isHeld = () => fs.existsSync(path.join(state, "holding"));
const isAway = () => fs.existsSync(path.join(state, "autopilot"));

export function timeIn(words, now) {
  const [, date, hour, minute = "00", half] =
    /^(?:(today|tomorrow|\d{4}-\d\d-\d\d) )?(\d{1,2})(?::(\d\d))?(am|pm)$/i.exec(words.trim()) ?? [];
  if (!hour || Number(hour) < 1 || Number(hour) > 12 || Number(minute) > 59)
    throw new Usage(`"${words}" isn't a time like 5pm, "tomorrow 9am" or "2027-01-23 11:07am"`);
  const isDay = /^\d/.test(date ?? ""),
    at = isDay ? new Date(`${date}T00:00`) : new Date(now);
  if (Number.isNaN(at.getTime())) throw new Usage(`there is no day ${date}`);
  at.setHours((Number(hour) % 12) + (half.toLowerCase() === "pm" ? 12 : 0), Number(minute), 0, 0);
  if (date?.toLowerCase() === "tomorrow" || (!date && at.getTime() <= now)) at.setDate(at.getDate() + 1);
  return at.getTime();
}
// What a session starts with. All that start-worker.sh would refuse for is refused here, where someone is there to put it right.
function startOf([brief, effort, model], options) {
  if (!brief || !effort || !model) throw new Usage("--start takes the brief, the effort and the model");
  const file = [path.resolve(brief), path.join(state, "notes", brief)].find((one) => fs.existsSync(one));
  if (!file) throw new Usage(`there is no brief ${brief}, here or in HQ's notes`);
  if (!["low", "medium", "high", "xhigh", "max"].includes(effort)) throw new Usage(`there is no effort ${effort}`);
  if (!options.some((one) => one === "--screen" || one === "--no-screen"))
    throw new Usage("after --, say --screen or --no-screen");
  if (!options.some((one) => one === "--repo" || one === "--in"))
    throw new Usage("after --, say where it works with --repo <checkout> or --in <folder>");
  for (const [i, flag] of options.entries()) {
    const value = options[i + 1];
    if (flag === "--size" && !["small", "medium", "big"].includes(value))
      throw new Usage("--size takes small, medium or big");
    if (flag === "--guess") {
      const range = /^(0|[1-9]\d{0,4})-([1-9]\d{0,4})$/.exec(value);
      if (!range || Number(range[1]) > Number(range[2]))
        throw new Usage("--guess takes a range in minutes, like 10-30");
    }
  }
  // Whole paths, since what starts it may stand in another folder.
  const whole = options.map((one, i) =>
    ["--repo", "--in"].includes(options[i - 1]) ? path.resolve(one).replaceAll("\\", "/") : one,
  );
  return { brief: file.replaceAll("\\", "/"), effort, model, options: whole, main: mainOf(whole) };
}
// The main checkout of where it works, as start-worker.sh finds it, so `--alone` holds in all its worktrees.
function mainOf(options) {
  const at = options[options.indexOf(options.includes("--in") ? "--in" : "--repo") + 1],
    { status, stdout } = spawnSync("git", ["-C", at, "rev-parse", "--path-format=absolute", "--git-common-dir"], {
      encoding: "utf8",
      windowsHide: true,
    });
  return status === 0 ? stdout.trim().replace(/\/\.git$/, "") : at;
}
function worksIn(folder) {
  if (folder === "nothing") return "";
  const at = path.resolve(folder).replaceAll("\\", "/");
  if (!fs.existsSync(at))
    throw new Usage(`there is no folder ${folder}. For work on no screens, say --works-in nothing`);
  return mainOf(["--in", at]);
}
// { fields, where } of what was typed after the name and the words.
export function asked(args, now) {
  const cut = args.indexOf("--"),
    options = cut < 0 ? [] : args.slice(cut + 1),
    left = cut < 0 ? [...args] : args.slice(0, cut),
    fields = {},
    where = {};
  const word = (flag, isNeeded = true) => {
    if (left.length && !left[0].startsWith("--")) return left.shift();
    if (isNeeded) throw new Usage(`${flag} needs something after it`);
  };
  while (left.length) {
    const flag = left.shift();
    if (["--today", "--tonight", "--later"].includes(flag)) fields.part = flag.slice(2);
    else if (flag === "--first") where.first = true;
    else if (flag === "--before") where.before = word(flag);
    else if (flag === "--says" || flag === "--why" || flag === "--cron" || flag === "--note")
      fields[flag.slice(2)] = word(flag);
    else if (flag === "--at") fields.at = timeIn(word(flag), now);
    else if (flag === "--daily") fields.every = "day";
    else if (flag === "--own") fields.own = true;
    else if (flag === "--free") fields.waits = null;
    else if (flag === "--alone") fields.alone = true;
    else if (flag === "--not-alone") fields.alone = null;
    else if (flag === "--ahead") fields.ahead = true;
    else if (flag === "--not-ahead") fields.ahead = null;
    else if (flag === "--works-in") fields.main = worksIn(word(flag));
    else if (flag === "--again") fields.started = null;
    else if (flag === "--waits-for") fields.waits = { on: "else", says: word(flag) };
    else if (flag === "--waits-you") {
      const says = word(flag, false);
      fields.waits = { on: "you", ...(says && { says }) };
    } else if (flag === "--waits-job") {
      const job = word(flag),
        says = word(flag, false);
      fields.waits = { on: "job", job, ...(says && { says }) };
    } else if (flag === "--start") fields.start = startOf([word(flag), word(flag), word(flag)], options);
    else throw new Usage(`I don't know ${flag}`);
  }
  if (options.length && !fields.start) throw new Usage("what comes after -- goes with --start");
  return { fields, where };
}

// What start-worker.sh would refuse in the night is refused here.
function checkName(name, start) {
  if (!/^[a-z0-9][a-z0-9-]{0,27}$/.test(name ?? ""))
    throw new Usage(`"${name ?? ""}" has to be a lowercase name like pinned-tabs`);
  if (!start) return;
  if (name.startsWith("test-"))
    throw new Usage("lead the name with what changes, since test- is for a throwaway session");
  if (name.split("-").length > 4) throw new Usage("name what changes in four words or fewer");
  if (/\d$/.test(name) && !start.options.includes("--version-name"))
    throw new Usage("name what changes without a number at the end, or add --version-name after -- for a version");
}
// A line as it would be kept, new or changed.
function checked(line, where) {
  const isTimed = list.isTimed(line);
  if (!line.says.trim()) throw new Usage("say in one line what they get");
  if (
    isTimed &&
    (line.part ||
      line.waits ||
      line.start ||
      line.alone ||
      line.ahead ||
      line.main !== undefined ||
      where.first ||
      where.before)
  )
    throw new Usage("what has a time has no place in the order, and nothing starts it");
  if (!isTimed && (line.every || line.own || line.cron)) throw new Usage("--daily, --own and --cron go with --at");
  checkName(line.name, line.start);
  return line;
}

// ---- the whole list, for HQ

export function listing(its, { now, running, away }) {
  const { lines } = its,
    begun = lines.filter(({ started }) => started),
    timed = lines.filter(list.isTimed).map((line) => ({ ...line, at: list.timeOf(line, now) })),
    out = [];
  const part = (name, some) => some.length && out.push(name, ...some.map((words) => `  ${words}`));
  const isLost = ({ name }) => running && !running.live.has(name);
  part(
    "Under way",
    begun.map(
      (line) =>
        `${line.name}: ${line.says}, since ${clock(line.started)}${isLost(line) ? ". NO SESSION HAS IT: mark it done, or `change ${line.name} --again`" : ""}`,
    ),
  );
  for (const one of list.PARTS)
    part(
      list.NAMES[one],
      lines
        .filter((line) => line.part === one && !line.started)
        .map((line, i) => {
          const more = [
            list.waitSays(line, lines, true),
            line.why,
            line.start ? "" : "by hand",
            line.alone ? "alone" : "",
            line.ahead ? "goes ahead" : "",
            line.note,
          ].filter(Boolean);
          return `${i + 1}. ${line.name}: ${line.says}${more.length ? ` (${more.join("; ")})` : ""}`;
        }),
    );
  part(
    "At a set time",
    timed
      .toSorted((a, b) => a.at - b.at)
      .map((line) => {
        const more = [
          line.at <= now ? "PAST: done, or a new time?" : "",
          line.cron ? `cron ${line.cron}` : "",
          line.own ? "only for HQ" : "",
          line.note,
        ].filter(Boolean);
        return `${list.whenSays(line, now)}: ${line.name}, ${line.says}${more.length ? ` (${more.join("; ")})` : ""}`;
      }),
  );
  if (!out.length) return "Nothing is planned.";
  const { line, hand } = list.nextUp(its, { night: away || list.isNight(now), live: running?.live ?? null });
  if (hand) out.push(`Start ${hand} by hand: it runs alone, and other work on those screens waits for it.`);
  out.push(line ? `Starts next: ${line.name}` : "Nothing can start by itself now.");
  return out.join("\n");
}

// ---- starting it

// An OpenCode worker's model is with its options.
export const startArgs = ({ name, says, start: { brief, effort, model, options } }) => [
  path.join(here, "start-worker.sh").replaceAll("\\", "/"),
  ...(options.includes("--opencode") ? [] : ["--model", model]),
  ...options,
  name,
  brief,
  effort,
  says,
];
const startWorker = (line) => {
  const its = spawnSync(BASH, startArgs(line), { encoding: "utf8", windowsHide: true });
  return { code: its.status ?? 1, said: `${its.stdout ?? ""}${its.stderr ?? ""}${its.error?.message ?? ""}`.trim() };
};
// `world` is what it asks and does outside the list, which a test has its own of.
export async function run(its = {}) {
  const world = { running, start: startWorker, rest, toToday, ...its };
  const till = Date.now() + LONGEST,
    letGo = hold(path.join(state, "schedule.run"));
  if (!letGo) {
    console.log("Another run is on already.");
    return 0;
  }
  try {
    while (Date.now() < till) {
      const now = await world.running(),
        { line, waiting } = list.nextUp(read(), {
          night: isAway() || list.isNight(Date.now()),
          live: now?.live ?? null,
          isFull: now?.busy >= Number(process.env.MOST || (isAway() ? list.AT_ONCE.away : list.AT_ONCE.here)),
        });
      if (!line && !waiting) {
        console.log("Nothing is left that can start by itself.");
        return 0;
      }
      if (!line || !now || isHeld()) {
        await world.rest(LOOKS);
        continue;
      }
      const { code, said } = world.start(line);
      if (code === 3) {
        await world.rest(AGAIN);
        continue;
      }
      console.log(`${clock(Date.now())} ${line.name} exit ${code}: ${said}`);
      if (code !== 0) return code;
      // start-worker.sh has said so by itself, unless its own call of this failed, and a line that stays would start twice.
      if (read().lines.some(({ name, started }) => name === line.name && !started))
        await write((its) => list.begun(its, line.name, Date.now()));
      await world.toToday();
    }
    console.log("Some work still waits after six hours. Start this again.");
    return 3;
  } finally {
    letGo();
  }
}

export async function main([verb, name, ...rest]) {
  const now = Date.now();
  if (!verb) {
    console.log(listing(read(), { now, running: await running(), away: isAway() }));
    return 0;
  }
  if (verb === "run") return run();
  if (verb === "started" || verb === "done" || verb === "drop") {
    // A script says it of every worker, and most have no line.
    const isQuiet = rest.includes("--if-there"),
      // A follow-up may have the name of the worker that ends, and an appointment is nobody's work.
      isIts = (line) => line.name === name && !list.isTimed(line) && Boolean(line.started) === (verb === "done");
    if (isQuiet && !read().lines.some(isIts)) return 0;
    const change = { started: list.begun, done: list.finished, drop: list.dropped }[verb];
    await write((its) => (isQuiet && !its.lines.some(isIts) ? its : change(its, name, now)));
    // What starts or ends writes to the log as well, which brings Today up to date.
    if (!isQuiet) await toToday();
    return 0;
  }
  if (verb !== "add" && verb !== "change") throw new Usage(`I don't know ${verb}`);
  if (verb === "add") {
    const [says, ...flags] = rest,
      { fields, where } = asked(flags, now);
    if (!says || says.startsWith("--")) throw new Usage("say in one line what they get");
    const line = checked({ name, says, ...(fields.at === undefined && { part: "today" }), ...fields }, where);
    fs.mkdirSync(state, { recursive: true });
    await write((its) => list.added(its, line, where));
  } else {
    const { fields, where } = asked(rest, now);
    await write((its) => {
      const next = list.changed(its, name, fields, where);
      checked(
        next.lines.find((line) => line.name === name),
        where,
      );
      return next;
    });
  }
  await toToday();
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error) => {
      console.error(`schedule: ${error.message}`);
      if (error instanceof Usage) console.error(usage());
      process.exitCode = error instanceof Usage ? 2 : 1;
    },
  );
