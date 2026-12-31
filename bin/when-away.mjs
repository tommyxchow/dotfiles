// when-away: runs the docs' daily jobs while nobody is at the computer, one after the other: packing pictures (docs-pictures.mjs),
// the send to GitHub (docs-backup.mjs), dropping old pictures (docs-history.mjs) and counting what's on the disk (disk-care.mjs). They slowed the computer while I worked
// (my ask, 2026-12-25).
//
// Away is ten minutes with no key and no pointer, or HQ's autopilot. A job two days late runs anyway. docs-history's hook starts one waiter
// at a turn's end when something is due, and it gives up after two hours with somebody there, since a later turn starts another.
//
// A job is { due, run, skip, stops }: `due()` is since when it is, and is asked at every turn's end, so it only looks at a file. `skip()` says there's
// nothing to do, once it has written that down. `run({ isLate, stop })` moves `due` on. With `stops` it asks `stop()` whether they're back.
// `idleOnly` jobs wait for real idle time even when late, then await a fresh check between batches.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { untouched } from "../herdr-app/fresh-engine.mjs";

export const DAY_MS = 24 * 60 * 60_000;
const AWAY_MS = 10 * 60_000;
const LATE_MS = 2 * DAY_MS;
const LOOK_MS = 10_000; // How soon it's noticed that they're back. Each look starts PowerShell.
const GIVES_UP_MS = 2 * 60 * 60_000;
const DEAD_MS = 15 * 60_000; // Longer than a waiter goes without a sign of life.
const AUTOPILOT = path.join(os.homedir(), ".local", "state", "hq", "autopilot");

const time = (file) => {
  try {
    return Number(fs.readFileSync(file, "utf8")) || 0;
  } catch {
    return 0;
  }
};
// One that can't say isn't, so it never holds up the others or has a waiter start at every turn's end.
const dueOf = (job) => {
  try {
    return job.due();
  } catch {
    return Infinity;
  }
};
// Whether nobody is at the computer, by how long it was untouched.
const awayAfter = (since, autopilot) => since >= AWAY_MS || fs.existsSync(autopilot);
// One that can't be read counts as somebody there.
export const isAway = async () => awayAfter((await untouched()) ?? 0, AUTOPILOT);
// Whether a waiter has to start, which this then counts on. `waiting` is the file that says one is there.
export function isDue(jobs, { waiting, now = Date.now() }) {
  if (now - time(waiting) < DEAD_MS || !jobs.some((job) => dueOf(job) <= now)) return false;
  fs.writeFileSync(waiting, String(now));
  return true;
}

// The last four are for the tests.
export async function runWhenAway(
  jobs,
  {
    waiting,
    idle = untouched,
    autopilot = AUTOPILOT,
    // One `aside` doesn't keep the program going once the work is over.
    rest = (ms, aside) =>
      new Promise((done) => {
        const timer = setTimeout(done, ms);
        if (aside) timer.unref();
      }),
    clock = Date.now,
  },
) {
  const from = clock(),
    failed = new Set(), // For the next waiter.
    runs = new Map(); // One that has to run again lets the others go first.
  let since = 0;
  const say = () => fs.writeFileSync(waiting, String(clock()));
  const looks = async () => {
    since = (await idle()) ?? 0;
    return awayAfter(since, autopilot);
  };
  const hasWork = (job) => {
    try {
      return !job.skip?.();
    } catch {
      failed.add(job);
      return false;
    }
  };
  const work = async (job, isLate) => {
    runs.set(job, (runs.get(job) ?? 0) + 1);
    let isBack = false,
      isOver = false;
    const follows = async () => {
      for (;;) {
        await rest(LOOK_MS, true);
        if (isOver) return;
        say();
        if (job.stops && !isLate && !isBack) isBack = !(await looks());
      }
    };
    follows().catch(() => {});
    try {
      await job.run({ isLate, stop: job.idleOnly ? async () => ((await idle()) ?? 0) < AWAY_MS : () => isBack });
    } catch {
      failed.add(job);
    } finally {
      isOver = true;
    }
  };
  try {
    for (;;) {
      say();
      const ready = jobs
        .filter((job) => !failed.has(job) && dueOf(job) <= clock() && hasWork(job))
        .sort((a, b) => (runs.get(a) ?? 0) - (runs.get(b) ?? 0));
      if (!ready.length) return;
      const away = await looks(),
        next = ready.find((job) => (job.idleOnly ? since >= AWAY_MS : away || clock() >= dueOf(job) + LATE_MS));
      if (next) {
        await work(next, !away);
        continue;
      }
      if (clock() - from >= GIVES_UP_MS) return;
      await rest(Math.max(60_000, AWAY_MS - since));
    }
  } finally {
    fs.rmSync(waiting, { force: true });
  }
}
