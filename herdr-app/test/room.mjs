// Lets a test in only when this computer has the memory for it, and while I'm at it only a few, counted over every session. So a big run waits
// its turn, never fills the computer and leaves me some of it. Memory ran out four times on 2026-12-31, each time with one session's tests beside
// another's, and that afternoon the suites of several sessions started 57 programs a second, with the virus scanner on three cores for them.
//
//   await room();                in fake-host.mjs, so a plain `node --test <file>` of any panel test has it too
//   node room.mjs <suite> <pid>  waits until there's room for a shell suite and prints the file that keeps its place, until that's removed or
//                                the program ends (`takes_place` in no-runaway.sh)
//
// Whoever is in has a file with the memory it may still take, and says every few seconds how much of that it has by now. It's gone with its
// program, and one that a killed program left counts for nothing. Those that wait go in the order they came, and one always runs. How much a
// test takes is what it took the last time. GitHub's computers run one session, so nothing waits there.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, freemem, homedir, totalmem } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { gone } from "./temp-folder.mjs";

const MB = 2 ** 20,
  KEEPS = 3072 * MB, // What stays free for everything else.
  UNKNOWN = 1024 * MB, // A test this computer hasn't run yet, since a big one taken for small lets too many in.
  SUITE = 300 * MB, // A shell suite.
  SUITE_CORES = 2, // With the small programs it starts all the time, and what the virus scanner makes of each.
  SUITE_LONGEST = 20 * 60_000, // It says nothing meanwhile, and run-tests.sh ends one long before.
  LOOK = 250,
  SAYS = 2000,
  QUIET = 60_000, // One that hasn't said anything for this long is gone, even if another program has its number by now.
  LOOK_THERE = 30_000, // How long it counts that I was there or away, since on Windows each look starts a program.
  LONGEST = 5 * 60_000; // With nobody ahead come or gone for this long, the first in line goes in anyway, so nothing keeps a test out for good.
// A test sets the clock, the timers and the home folder to its own.
const { now } = Date,
  { setInterval, setTimeout, clearInterval } = globalThis;

// macOS counts as used what it could free at once, so there it's asked the way its own gauge is.
const freeNow = async () => {
  if (process.platform !== "darwin") return freemem();
  const { memoryNow } = await import("../mods/tc-side/machine.mjs"),
    used = await memoryNow();
  return used === null ? freemem() : totalmem() * (1 - used / 100);
};
// How many cores' worth of tests may run while I'm at the computer: a third, so two suites or five test files of 16. A test for the limit itself
// sets its own.
const MOST = Math.max(3, Math.floor(availableParallelism() / 3));
// Whether I'm at it, as the jobs that wait until I'm away see it (bin/when-away.mjs). A Linux has no window of mine.
const isThere = async () => {
  if (!["win32", "darwin"].includes(process.platform)) return false;
  const { isAway } = await import("../../bin/when-away.mjs");
  return !(await isAway());
};
const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return { need: UNKNOWN, has: 0 }; // Being written just now.
  }
};

export class Room {
  constructor(
    dir,
    {
      free = freeNow,
      there = isThere,
      most = MOST,
      cores = 1,
      pid = process.pid,
      has = process.memoryUsage.rss,
      says = console.error,
    } = {},
  ) {
    Object.assign(this, { dir, free, there, most, cores, pid, has, says });
    this.file = join(dir, `${String(now()).padStart(15, "0")}-${pid}.in`);
  }
  // Who else is there, the first to come first.
  others() {
    const all = [];
    for (const name of readdirSync(this.dir).sort()) {
      const pid = /^\d+-(\d+)\.in$/.exec(name)?.[1],
        file = join(this.dir, name);
      if (!pid || file === this.file) continue;
      try {
        const quiet = now() - statSync(file).mtimeMs,
          one = read(file);
        if (gone(Number(pid)) || quiet > (one.isSuite ? SUITE_LONGEST : QUIET)) rmSync(file, { force: true });
        else all.push({ name, ...one });
      } catch {} // It left as we looked.
    }
    return all;
  }
  write(isIn) {
    writeFileSync(this.file, JSON.stringify({ need: this.need, has: this.has(), isIn, cores: this.cores }));
  }
  // Whether I'm at the computer. One look counts for every test, and is only taken by one that would have to wait for it.
  async isBusy() {
    const file = join(this.dir, "there.json");
    let known = null;
    try {
      known = JSON.parse(readFileSync(file, "utf8"));
    } catch {}
    const age = now() - (known?.at ?? 0);
    if (age >= 0 && age < LOOK_THERE) return known.is;
    // No test fails for this: where it can't be told, nobody waits.
    const is = await this.there().catch(() => false);
    try {
      writeFileSync(file, JSON.stringify({ at: now(), is }));
    } catch {}
    return is;
  }
  async fits() {
    const others = this.others(),
      inside = others.filter(({ isIn }) => isIn);
    const ahead = others.filter(({ isIn, name }) => !isIn && name < basename(this.file)),
      line = [...inside, ...ahead].map(({ name, isIn }) => name + isIn).join();
    if (line !== this.line) Object.assign(this, { line, still: performance.now() });
    // One that a suite started isn't in line: who's ahead may be waiting for that suite to end.
    this.isFirst = !ahead.length || !this.cores;
    if (!line) return true;
    if (!this.isFirst) return false;
    const busy = inside.reduce((sum, { cores = 1 }) => sum + cores, 0);
    this.why = "I'm at this computer, and a few tests run already";
    if (this.cores && inside.length && busy + this.cores > this.most && (await this.isBusy())) return false;
    this.why = "other tests have this computer's memory";
    const coming = inside.reduce((sum, { need, has }) => sum + Math.max(0, need - has), 0);
    return (await this.free()) - coming - Math.max(0, this.need - this.has()) >= KEEPS;
  }
  // `waited` is a file with a line for each second anything waited, which the time limits of run-tests.sh leave out.
  async enter(need = UNKNOWN, { name = "This test", waited, look = LOOK, longest = LONGEST } = {}) {
    this.need = need;
    mkdirSync(this.dir, { recursive: true });
    this.write(false);
    for (let isFirst = true; !(await this.fits()); isFirst = false) {
      if (this.isFirst && performance.now() - this.still > longest) break;
      if (isFirst) this.says(`${name} waits for room: ${this.isFirst ? this.why : "others came before it"}.`);
      if (waited) appendFileSync(waited, `${Math.floor(now() / 1000)}\n`);
      await new Promise((done) => setTimeout(done, look));
      this.write(false); // Again, since others take it for gone when the computer slept.
    }
    this.write(true);
    this.timer = setInterval(() => this.write(true), SAYS).unref();
  }
  // Goes on for the program with this id, which can't say anything itself.
  keepFor(pid) {
    const file = join(this.dir, `${String(now()).padStart(15, "0")}-${pid}.in`);
    writeFileSync(file, JSON.stringify({ need: 0, has: 0, isIn: true, cores: this.cores, isSuite: true }));
    this.leave();
    return file;
  }
  leave() {
    clearInterval(this.timer);
    rmSync(this.file, { force: true });
  }
}

const at = process.env.TEST_ROOM ?? join(homedir(), ".local", "state", "test-room");
let mine = null;
// What a test took goes once it hasn't run for a month.
function forgets(dir) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (name.endsWith(".took") && now() - statSync(file).mtimeMs > 30 * 24 * 60 * 60_000) rmSync(file, { force: true });
  }
}
export async function room() {
  if (mine || process.env.CI) return;
  const file = process.argv[1] ?? "",
    // By its place in the repo, which each checkout has at another path.
    took = join(at, `${relative(join(import.meta.dirname, "../.."), resolve(file)).replace(/[^\w.-]+/g, "_")}.took`),
    isKnown = existsSync(took);
  let need = UNKNOWN;
  try {
    need = Number(readFileSync(took, "utf8")) || UNKNOWN;
  } catch {}
  mine = new Room(at, process.env.TEST_PLACE ? { cores: 0 } : {}); // Started by a suite, which has a place for both.
  process.once("exit", () => {
    if (!mine) return;
    // A run of a few of its tests takes less and says little of the next, so it only goes down bit by bit.
    const most = Math.max(process.resourceUsage().maxRSS * 1024, isKnown ? need * 0.9 : 0);
    try {
      mine.leave();
      writeFileSync(took, String(Math.round(most)));
      if (!isKnown) forgets(at); // Seldom, and a test that's renamed is a new one.
    } catch {}
  });
  await mine.enter(need, { name: basename(file), waited: process.env.TEST_WAITED });
}
// For one that only starts others and waits for them: they come in by themselves, and would wait for it.
export function leaveRoom() {
  mine?.leave();
  mine = null;
}

if (import.meta.main) {
  const [name, pid] = process.argv.slice(2),
    its = new Room(at, { cores: SUITE_CORES });
  await its.enter(SUITE, { name });
  console.log(its.keepFor(Number(pid)));
}
