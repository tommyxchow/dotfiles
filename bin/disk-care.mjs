#!/usr/bin/env node
// disk-care: what our own setup takes on this disk, by kind, and the limits that keep it from growing for good.
//
//   disk-care          the last count: each kind, how it changed in a week, and which are past their size
//   disk-care count    counts now, which takes minutes, and drops what's past its limit
//   disk-care scratch  only says what of old sessions' scratch the next count deletes, and what stays in it (old-scratch.mjs has the rules)
//   disk-care over     what HQ hears of, "<its name><tab><words>" (inbox-check.sh asks once an hour)
//
// docs-history's daily run does the count while nobody is at the computer, so nothing of this runs by itself. A line a day goes in
// ~/.local/state/disk-care/days.jsonl, and the Machine card shows the last one.
//
// To add a store of ours, give it a line in limitsOf, with what set the number. A new kind goes in kindsOf. Nothing here follows a link.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { daysFile, daysIn, lastCount } from "../herdr-app/mods/tc-side/disk-days.mjs";
import { LOW, roomOf } from "../herdr-app/mods/tc-side/disk-room.js";
import { macScratch, oldScratch } from "./old-scratch.mjs";
import { hold, replaceFile } from "./replace-file.mjs";

const DAY = 864e5,
  GB = 2 ** 30;
// A count that takes longer is cut off and says so, and is no use a week later. It took 6 minutes here with 2 million files, and over 15 with
// a big job beside it.
const MOST_MS = 40 * 60_000;
// A day's takes 3 to 5 minutes, nearly all of it reading what 14 days of chats name, 26 GB on December 31. Only a pile of weeks gets near
// this, and it goes on the next day.
const SCRATCH_MS = 15 * 60_000;
// A year of days, about 80 KB.
const LINES = 400;
// Tommy said on December 30 that nothing but finished work folders is deleted before a yes, so a limit counts only for what was
// written after it went live. Once what's older has its yes, this line and its use go.
const SINCE = Date.parse("2026-12-31T00:00:00-08:00");
const places = (home, temp) => {
  const at = (...parts) => path.join(home, ...parts),
    local = at("AppData/Local"),
    scratch = [path.join(temp, "claude"), path.join(temp, "opencode"), `/private/tmp/claude-${process.getuid?.()}`];
  return { at, local, scratch, state: at(".local/state") };
};

// What's counted, each with its size in GB past which HQ hears of it. All are guesses, about twice what a week of work leaves once
// old things go, but for packages, which is what they took on December 30.
export function kindsOf(home, temp) {
  const { at, local, scratch, state } = places(home, temp);
  return [
    { id: "scratch", name: "Scratch of sessions", most: 60, at: scratch },
    { id: "temp", name: "The rest of Temp", most: 20, at: [temp], but: scratch },
    { id: "folders", name: "Work folders", most: 120, at: [at(".herdr/worktrees"), at(".herdr/held")] },
    {
      id: "chats",
      name: "Chats",
      most: 45,
      at: [at(".claude/projects"), at(".claude2/projects"), at(".codex/sessions"), at(".local/share/opencode")],
    },
    { id: "state", name: "What Herdr and HQ keep", most: 25, at: [state] },
    { id: "docs", name: "Docs", most: 5, at: [at("docs")] },
    {
      id: "packages",
      name: "Packages",
      most: 25,
      at: [
        ...["pnpm", "pnpm-cache", "Pub/Cache", "ms-playwright", "uv"].map((name) => path.join(local, name)),
        ...[".bun/install/cache", ".gradle", ".pub-cache", ".cache/uv", ".cache/ms-playwright"].map((name) => at(name)),
        ...["pnpm", "Caches/pnpm", "Caches/ms-playwright"].map((name) => at("Library", name)),
      ],
    },
  ];
}

// What our setup writes that nothing else ends. `days` is since anything in it last changed. A log that reaches `mb` is set aside whole as
// <name>.old, in place of the one before, so there are never more than two and no line is lost while a program adds one.
// 90 days is what Activity keeps, and what Analytics and a retro can look back at.
// hq/model-jobs.jsonl isn't here: Analytics reads all of it, and it grows by some 10 KB a day.
export function limitsOf(home, temp) {
  const { local, state: kept } = places(home, temp),
    state = (name) => path.join(kept, name),
    core = { only: /^try-\d+-\d+$/, days: 7 };
  return [
    // A private window's own core. One that's still open writes in its folder.
    { at: state("herdr-core"), ...core },
    { at: path.join(local, "herdr-core"), ...core },
    // The before of a screen, looked at while a task runs. Tasks here take days, not weeks.
    { at: state("herdr-photos"), days: 30 },
    { at: path.join(temp, "herdr-labels"), days: 30 },
    { at: state("cloud-sessions/noted"), only: /\.json$/, days: 90 },
    { at: state("herdr-used"), only: /^\d{4}-\d\d-\d\d\.json$/, days: 90 },
    { at: state("tldr/reports"), only: /\.json$/, days: 90 },
    { at: state("hq/closes/seen"), days: 90 },
    { at: state("hq/closes-archive"), days: 90 },
    // The pictures picture.mjs makes to look at. Not mktemp's tmp.*, since any program's script can have made those.
    { at: temp, only: /^check-[0-9a-f]{8}-.*\.png$/, days: 7 },
    // Read for what went wrong lately, and the retro counts a day's lines in the second. The first grows by 40 KB a day, the others by less.
    { at: state("herdr-windows/log.jsonl"), mb: 1 },
    { at: state("herdr-leftovers.jsonl"), mb: 1 },
    { at: state("hq/unlist.log"), mb: 1 },
    { at: state("hq/restart.log"), mb: 1 },
  ];
}

const lstat = (at, options) => {
  try {
    return fs.lstatSync(at, options);
  } catch {
    return null; // Gone while this ran, or not ours to read.
  }
};
const listed = (at) => {
  try {
    return fs.readdirSync(at, { withFileTypes: true });
  } catch {
    return [];
  }
};

// The bytes under these places. A file with several names (a package linked into many projects) counts once.
export async function sizeOf(tops, { but = [], until = Infinity, seen = new Set() } = {}) {
  const left = tops.filter((at) => lstat(at)?.isDirectory()),
    skip = new Set(but.map((at) => path.resolve(at)));
  let bytes = 0,
    files = 0;
  while (left.length) {
    if (Date.now() > until) return { bytes, files, cut: true };
    const at = left.pop();
    for (const one of listed(at)) {
      const its = path.join(at, one.name);
      if (one.isSymbolicLink() || skip.has(its)) continue;
      if (one.isDirectory()) {
        left.push(its);
        continue;
      }
      const stat = lstat(its, { bigint: true });
      if (!stat) continue;
      if (stat.nlink > 1n) {
        const id = `${stat.dev}:${stat.ino}`;
        if (seen.has(id)) continue;
        seen.add(id);
      }
      bytes += Number(stat.size);
      files++;
    }
  }
  return { bytes, files, cut: false };
}

// When the oldest file in it was written, and when anything in it last changed.
function stamp(stat) {
  if (!stat.isFile() && !stat.isDirectory() && !stat.isSymbolicLink() && !stat.isSocket())
    throw new Error("unknown file type");
  return `${stat.dev}:${stat.ino}:${stat.mode}:${stat.size}:${stat.mtimeNs}`;
}
function timesOf(at) {
  const left = [at],
    times = { first: Infinity, last: 0, entries: new Map() };
  while (left.length) {
    const its = left.pop(),
      stat = fs.lstatSync(its, { bigint: true });
    times.entries.set(path.relative(at, its), stamp(stat));
    times.last = Math.max(times.last, Number(stat.mtimeMs));
    if (stat.isDirectory()) left.push(...fs.readdirSync(its).map((name) => path.join(its, name)));
    else times.first = Math.min(times.first, Number(stat.mtimeMs));
  }
  return times;
}

// Drops what's past its limit, and gives how many of each went.
const GONE = ".gone-";
export function applyLimits(limits, { now = Date.now(), since = SINCE } = {}) {
  const dropped = {},
    drop = (at, its, entries) => {
      const aside = path.join(at, `${GONE}${randomUUID()}-${path.basename(its)}`);
      // Windows won't rename a folder something is open in, so one in use stays whole.
      fs.renameSync(its, aside);
      try {
        const now = timesOf(aside).entries;
        if (now.size !== entries.size || [...entries].some(([name, was]) => now.get(name) !== was))
          throw new Error("contents changed");
        for (const [name, was] of [...entries].reverse()) {
          for (let parent = name; parent;) {
            parent = path.dirname(parent);
            if (parent === ".") parent = "";
            const dir = fs.lstatSync(path.join(aside, parent), { bigint: true });
            if (!dir.isDirectory() || !entries.get(parent)?.startsWith(`${dir.dev}:${dir.ino}:${dir.mode}:`))
              throw new Error("ancestor changed");
          }
          const file = path.join(aside, name),
            stat = fs.lstatSync(file, { bigint: true });
          if (stat.isDirectory()) {
            if (!was.startsWith(`${stat.dev}:${stat.ino}:${stat.mode}:`)) throw new Error("directory changed");
            fs.rmdirSync(file);
          } else {
            if (stamp(stat) !== was) throw new Error("file changed");
            fs.unlinkSync(file);
          }
        }
      } catch (error) {
        if (!fs.lstatSync(its, { throwIfNoEntry: false })) fs.renameSync(aside, its);
        else console.warn(`disk-care: kept changed contents at ${aside}`);
        throw error;
      }
      dropped[path.basename(at)] = (dropped[path.basename(at)] ?? 0) + 1;
    };
  for (const { at, only, days, mb } of limits) {
    const its = lstat(at);
    try {
      if (mb && its?.isFile() && its.size >= mb * 2 ** 20) {
        const old = `${at}.old`;
        if (since && lstat(old)) continue; // Its time is its last line's, so it can hold lines from before.
        replaceFile(at, old);
        dropped[path.basename(at)] = 1;
      }
    } catch {
      /* A program has it open: the next day tries again. */
    }
    // A store that is itself a link leads to a place that may not be ours.
    if (!days || !its?.isDirectory()) continue;
    let names;
    try {
      names = fs.readdirSync(at);
    } catch (error) {
      console.warn(`disk-care: couldn't list ${at}: ${error.message}`);
      continue;
    }
    for (const name of names) {
      const one = path.join(at, name);
      if (name.startsWith(GONE)) {
        // Older runs used just the prefix. Restore the name and let the next run inspect it.
        const original = name.slice(GONE.length).replace(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}-/, "");
        if (only && !only.test(original)) continue;
        try {
          const to = path.join(at, original);
          if (
            !original ||
            original.startsWith(GONE) ||
            path.dirname(to) !== at ||
            fs.lstatSync(to, { throwIfNoEntry: false })
          )
            throw new Error("the original name isn't free");
          if (fs.lstatSync(one).isSymbolicLink()) throw new Error("it's a link");
          fs.renameSync(one, to);
        } catch (error) {
          console.warn(`disk-care: kept ${one}: ${error.message}`);
        }
        continue;
      }
      if (only && !only.test(name)) continue;
      try {
        if (fs.lstatSync(one).isSymbolicLink()) continue;
        const { first, last, entries } = timesOf(one);
        if (Math.min(first, last) < since || now - last < days * DAY) continue;
        drop(at, one, entries);
      } catch (error) {
        console.warn(`disk-care: kept ${one}: ${error.message}`);
      }
    }
  }
  return dropped;
}

const sum = (list) => list.reduce((all, { bytes }) => all + bytes, 0);
export async function count({ home = os.homedir(), temp = os.tmpdir(), now = Date.now(), since, ...tries } = {}) {
  const file = daysFile(home);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const free = hold(`${file}.lock`);
  if (!free) throw new Error("another count is running");
  try {
    const dropped = applyLimits(limitsOf(home, temp), { now, since });
    // The count goes on whatever comes of this, and says so.
    const scratch = await oldScratch({ home, temp, now, until: Date.now() + SCRATCH_MS, really: true, ...tries }).then(
      ({ go, stopped }) => ({ paths: go.length, bytes: sum(go), stopped }),
      (error) => ({ paths: 0, bytes: 0, stopped: error.message.split("\n")[0] }),
    );
    const until = Date.now() + MOST_MS,
      seen = new Set(),
      kinds = {},
      cut = [];
    for (const kind of kindsOf(home, temp)) {
      const size = await sizeOf(kind.at, { but: kind.but, until, seen });
      kinds[kind.id] = size.bytes;
      if (size.cut) cut.push(kind.id);
    }
    const disk = fs.statfsSync(home),
      day = { at: now, free: disk.bavail * disk.bsize, total: disk.blocks * disk.bsize, kinds, cut, dropped, scratch };
    const days = [...daysIn(home), day].slice(-LINES);
    fs.writeFileSync(`${file}.next`, `${days.map((one) => JSON.stringify(one)).join("\n")}\n`);
    replaceFile(`${file}.next`, file);
    return day;
  } finally {
    free();
  }
}

const gb = (bytes) => `${(bytes / GB).toFixed(Math.abs(bytes) < 10 * GB ? 1 : 0)} GB`;
const mb = (bytes) => `${(bytes / 2 ** 20).toFixed(1)} MB`;
const grew = (bytes) => (bytes === null ? "" : `, ${bytes < 0 ? "down" : "up"} ${gb(Math.abs(bytes))} in a week`);

// A name for each that changes only when it's worth hearing again: at each further time over its size.
export function over({ home = os.homedir(), temp = os.tmpdir() } = {}) {
  const last = lastCount(home);
  if (!last) return [];
  const found = kindsOf(home, temp)
    .filter(({ id, most }) => last.kinds[id] > most * GB)
    .map(({ id, name, most }) => [
      `disk ${id} ${Math.floor(last.kinds[id] / (most * GB))}`,
      `disk: ${name} takes ${gb(last.kinds[id])}${grew(last.weeks[id])}, past the ${most} GB it should stay under. The kinds and what clears each: bin/disk-care.mjs`,
    ]);
  // A day's trouble goes by itself, like a program that has something open.
  const stuck = daysIn(home).slice(-3);
  if (stuck.length === 3 && stuck.every(({ scratch }) => scratch?.stopped))
    found.push([
      "disk scratch stopped",
      `disk: old scratch of sessions hasn't all been looked at for three days: ${last.scratch.stopped}`,
    ]);
  if (roomOf(last.free))
    found.unshift([
      `disk free ${roomOf(last.free)}`,
      `disk: only ${gb(last.free)} is free, and under ${LOW / GB} builds and Git start to fail`,
    ]);
  return found;
}

// For docs-history's daily run (when-away.mjs), which waits until nobody is at the computer.
export function countJob({ home = os.homedir(), work } = {}) {
  const due = path.join(home, ".local/state/disk-care/due"),
    next = (after) => fs.writeFileSync(due, String(Date.now() + after));
  return {
    due() {
      if (fs.existsSync(due)) return Number(fs.readFileSync(due, "utf8")) || 0;
      fs.mkdirSync(path.dirname(due), { recursive: true });
      next(DAY); // As the other jobs do, so a computer that's just set up is left alone.
      return Infinity;
    },
    async run() {
      next(DAY); // First, so one that fails waits for tomorrow too.
      await (
        work ??
        (() => promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), "count"], { windowsHide: true }))
      )();
    },
  };
}

async function main([command, ...rest]) {
  if (rest.length || ![undefined, "count", "over", "scratch"].includes(command)) {
    console.error("usage: disk-care [count | scratch | over]");
    return 2;
  }
  if (command === "over") {
    for (const line of over()) console.log(line.join("\t"));
    return 0;
  }
  // Somebody can be at the computer, and what this starts takes it over.
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  if (command === "scratch") {
    const { go, stays, stopped } = await oldScratch({ home: os.homedir(), temp: os.tmpdir(), mac: macScratch() });
    for (const { at, bytes, why } of stays) console.log(`stays\t${mb(bytes)}\t${at}\t${why}`);
    for (const { at, bytes } of go) console.log(`goes\t${mb(bytes)}\t${at}`);
    console.log(
      `${go.length} go, ${gb(sum(go))}. ${stays.length} stay, ${gb(sum(stays))}.${stopped ? ` Not all: ${stopped}` : ""}`,
    );
    return 0;
  }
  if (command === "count") await count({ mac: macScratch() });
  const last = lastCount();
  if (!last) {
    console.log(
      "Nothing is counted yet. The first count comes when nobody is at the computer, or now with: disk-care count",
    );
    return 0;
  }
  console.log(
    `${gb(last.all)} is ours${grew(last.week)}, and ${gb(last.free)} of ${gb(last.total)} is free, ${new Date(last.at).toLocaleString()}`,
  );
  for (const { id, name, most } of kindsOf(os.homedir(), os.tmpdir()))
    console.log(
      `- ${name}: ${gb(last.kinds[id] ?? 0)}${grew(last.weeks[id] ?? null)}${last.kinds[id] > most * GB ? `, past its ${most} GB` : ""}${last.cut?.includes(id) ? ", and the count was cut off" : ""}`,
    );
  const gone = Object.entries(last.dropped ?? {});
  if (last.scratch?.paths)
    console.log(
      `Old scratch of sessions deleted: ${gb(last.scratch.bytes)}. Each path: ~/.local/state/disk-care/deleted.log`,
    );
  if (last.scratch?.stopped) console.log(`Old scratch of sessions, not all looked at: ${last.scratch.stopped}`);
  if (gone.length) console.log(`Dropped past their limit: ${gone.map(([name, n]) => `${n} of ${name}`).join(", ")}`);
  return 0;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)))
  process.exitCode = await main(process.argv.slice(2));
