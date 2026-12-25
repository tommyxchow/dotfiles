// How busy this computer is, for the foot of the sidebar (usage-foot.js), which runs it with Node:
//
//   node machine.mjs now <ms>       { at, busy, memory } in percent, no older than <ms>
//   node machine.mjs closer <pid>…  { swap: { used, total } | null, by: { <pid>: bytes } }, what each of these programs and
//                                   all it started have in memory
//
// Busy is the share of the time every core was at work since the last reading, which is what start-worker.sh in the hq skill
// waits five seconds to see (the other counter Windows has goes to 100% on a machine that only runs fast). The system counts
// that time by itself, so the last reading is kept in a file and nothing has to wait. Every window of every Herdr reads that
// file, and only the first one to find it old takes a new reading.

import { execFile } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { cpus, freemem, homedir, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const FILE = join(homedir(), ".local", "state", "herdr-machine.json");
// Two readings this close tell little, and two this far apart, like over a night's sleep, tell nothing of now. Then it waits
// a second between two of its own.
const LEAST = 2000,
  MOST = 60_000,
  WAIT = 1000;
// Busy is over this long, so one short command never shows as a full computer.
const OVER = 25_000;

const run = async (command, args) =>
  (
    await promisify(execFile)(command, args, {
      windowsHide: true,
      timeout: 15_000,
      maxBuffer: 1 << 25,
      env: { ...process.env, LC_ALL: "C" },
    })
  ).stdout;

export function counted(cores = cpus()) {
  let idle = 0,
    total = 0;
  for (const { times } of cores) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.irq + times.idle;
  }
  return { idle, total };
}
// Null where the counts can't be compared, as after a restart.
export function busyFrom(was, now) {
  const total = now.total - was.total,
    idle = now.idle - was.idle;
  return total > 0 && idle >= 0 ? Math.max(0, Math.min(100, Math.round(100 * (1 - idle / total)))) : null;
}
// Which kept reading to count from: the oldest of the last OVER, else the newest that still tells something of now, or null.
export function since(kept, at) {
  const good = kept.filter((one) => at - one.at >= LEAST && at - one.at <= MOST);
  return good.find((one) => at - one.at <= OVER) ?? good.at(-1) ?? null;
}

// macOS says how much is free as its own pressure gauge does. What Node calls free there leaves out all it could free at once.
export async function memoryNow() {
  if (process.platform === "darwin") {
    const free = Number(await run("sysctl", ["-n", "kern.memorystatus_level"]).catch(() => NaN));
    return Number.isFinite(free) ? Math.round(100 - free) : null;
  }
  return Math.round(100 * (1 - freemem() / totalmem()));
}

// One reading a minute goes in the day's notes for Analytics (shared/day-notes.js), where a test holds the folder and the days to this. As a day
// begins, the older ones go, of each kind.
const NOTES = "analytics",
  KINDS = ["machine", "limits", "stood"],
  KEEP_DAYS = 90,
  MINUTE = 60_000;
const dayOf = (at) => {
  const d = new Date(at),
    two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
export function note(folder, { at, busy, memory }) {
  try {
    const file = join(folder, "machine", `${dayOf(at)}.jsonl`);
    if (!existsSync(file)) {
      const first = `${dayOf(new Date(at).setDate(new Date(at).getDate() - KEEP_DAYS + 1))}.jsonl`;
      for (const kind of KINDS.map((name) => join(folder, name)).filter(existsSync))
        for (const old of readdirSync(kind).filter((name) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(name) && name < first))
          rmSync(join(kind, old), { force: true });
      mkdirSync(join(folder, "machine"), { recursive: true });
    }
    appendFileSync(file, `${JSON.stringify({ at, busy, memory })}\n`);
  } catch {
    /* A full disk, say. The rings still get their reading. */
  }
}

function kept(file) {
  try {
    const it = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(it.counts) ? it : null;
  } catch {
    return null;
  }
}
export async function now(
  most,
  file = FILE,
  {
    clock = Date.now,
    count = counted,
    wait = (ms) => new Promise((done) => setTimeout(done, ms)),
    memory = memoryNow,
  } = {},
) {
  const was = kept(file),
    age = was ? clock() - was.at : Infinity;
  if (age >= 0 && age < most) return was;
  const counts = (was?.counts ?? []).filter((one) => one.at <= clock());
  let here = { at: clock(), ...count() },
    from = since(counts, here.at),
    busy = from && busyFrom(from, here);
  if (busy === null) {
    from = here;
    await wait(WAIT);
    here = { at: clock(), ...count() };
    busy = busyFrom(from, here);
  }
  const wasNoted = was?.noted <= here.at && here.at - was.noted < MINUTE,
    it = {
      at: here.at,
      busy,
      memory: await memory(),
      noted: wasNoted ? was.noted : here.at,
      counts: [...counts.filter((one) => here.at - one.at <= OVER && one.total <= here.total), here],
    };
  // Written whole and then put in place, so nobody reads half of it.
  const next = `${file}.${process.pid}`;
  // Windows refuses while another window has it open, and then that one's reading does as well.
  try {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(next, JSON.stringify(it));
    renameSync(next, file);
    if (!wasNoted) note(join(dirname(file), NOTES), it);
  } catch {
    rmSync(next, { force: true });
  }
  return it;
}

// Each program as [pid, the one that started it, bytes, when it started]. A number is used again once its program has ended, so
// one that's older than what it's said to have started isn't what started it, but another with its number.
export function sums(programs, roots) {
  const under = new Map(),
    by = new Map(programs.map((one) => [one[0], one]));
  for (const one of programs) {
    const from = by.get(one[1]);
    if (from && from !== one && !(from[3] > one[3])) under.set(from[0], [...(under.get(from[0]) ?? []), one]);
  }
  const seen = new Set(),
    sum = (one) => {
      if (seen.has(one[0])) return 0;
      seen.add(one[0]);
      return one[2] + (under.get(one[0]) ?? []).reduce((all, next) => all + sum(next), 0);
    };
  return Object.fromEntries(
    roots.flatMap((pid) => {
      seen.clear();
      return by.has(pid) ? [[pid, sum(by.get(pid))]] : [];
    }),
  );
}
// The smaller of what's in memory and what's its own, since what programs share would count once for each.
const ASKS =
  "$p = Get-CimInstance Win32_PageFileUsage; 'swap ' + ($p | Measure-Object CurrentUsage -Sum).Sum + ' ' + ($p | Measure-Object AllocatedBaseSize -Sum).Sum; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount,CreationDate | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $([Math]::Min($_.WorkingSetSize, $_.PrivatePageCount)) $(if ($_.CreationDate) { $_.CreationDate.Ticks } else { 0 })\" }";
export function readWindowsList(text) {
  const [, used, total] = /^swap (\d+) (\d+)/m.exec(text) ?? [],
    mb = 1 << 20;
  return {
    swap: Number(total) ? { used: used * mb, total: total * mb } : null,
    programs: text
      .split(/\r?\n/)
      .flatMap((line) => (/^\d+ \d+ \d+ \d+$/.test(line.trim()) ? [line.trim().split(" ").map(Number)] : [])),
  };
}
const UNITS = { K: 2 ** 10, M: 2 ** 20, G: 2 ** 30 };
export function readMacSwap(text) {
  const [used, total] = ["used", "total"].map((name) => {
    const [, n, unit] = new RegExp(`${name} = ([\\d.]+)([KMG])`).exec(text) ?? [];
    return n ? Number(n) * UNITS[unit] : null;
  });
  return total ? { used, total } : null; // macOS makes it as it's needed, so there can be none.
}
export const readUnixList = (text) =>
  text.split("\n").flatMap((line) => {
    const [pid, from, kb] = line.trim().split(/\s+/).map(Number);
    return Number.isInteger(kb) ? [[pid, from, kb * 1024, 0]] : [];
  });
export async function closer(roots) {
  if (process.platform === "win32") {
    const { swap, programs } = readWindowsList(
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ASKS]),
    );
    return { swap, by: sums(programs, roots) };
  }
  const [list, swap] = await Promise.all([
    run("ps", ["-A", "-o", "pid=,ppid=,rss="]),
    process.platform === "darwin" ? run("sysctl", ["-n", "vm.swapusage"]).then(readMacSwap, () => null) : null,
  ]);
  return { swap, by: sums(readUnixList(list), roots) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [what, ...rest] = process.argv.slice(2);
  const { counts, noted, ...said } = what === "closer" ? await closer(rest.map(Number)) : await now(Number(rest[0]));
  process.stdout.write(JSON.stringify(said));
}
