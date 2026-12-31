// What this computer is doing right now, for the card at the sidebar's foot (usage-foot.js), which runs it with Node every
// couple of seconds while the card is up and never while it isn't:
//
//   node vitals.mjs   { from, at, cpu, own: { cpu, of }, programs: [{ name, file, cpu }], most: [{ name, file, bytes }],
//                       ram: { used, total }, disk: { free, total, ours, week }, network: { down, up },
//                       gpu: { used, memory: { used, total }, heat, watts } }
//   node vitals.mjs quick   the same with only what's there at once: ram, disk and gpu. The rest takes a list of every program.
//
// `own` is what your sessions use, with all they started, and `of` which programs that is. `programs` and `most`, the ones that hold the
// most memory, are only what's left, so nothing counts twice. Each has a plain name (program-names.mjs) beside its file's.
//
// `ours` is what our own setup took at its last daily count, and `week` how much more that is than a week before (disk-days.mjs).
//
// Shares are in percent of the whole computer, sizes in bytes, speeds in bytes a second, heat in Celsius. What a computer can't
// say is null, and the card leaves it out. The system only counts up, so a share or a speed is the difference from the reading
// before, kept in a file. The first one in a while has none to compare with, and the card asks again right away.
//
// It reads only what's built in, plus two that are used where they're already there: nvidia-smi, which comes with NVIDIA's
// driver, and macmon (MIT, brew install macmon), the only way to a Mac's heat and watts with no password.

import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { cpus, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { lastCount } from "./disk-days.mjs";
import { busyFrom, counted, memoryNow } from "./machine.mjs";
import { isKnown, isTool, plainName } from "./program-names.mjs";
import { replaceFile } from "./replace-file.mjs";

const FILE = join(homedir(), ".local", "state", "herdr-vitals.json");
// Two readings nearer than this say little, so another window's is used as it is. Two further apart say nothing of now.
const LEAST = 1000,
  MOST = 30_000;
// Twice what the card shows, since a program keeps its place there while it's among these.
const TOP = 8;
const MB = 2 ** 20;
// What holds the most memory: more than the one that's shown, since that one keeps its place while it's nearly the first.
const HOLD = 3;
// Under this many percent, work that no program explains is as likely rounding, or the drivers'.
const OVER = 4;
// A Mac's list leaves out its own kernel, so there that work is in it too.
export const ENDED = process.platform === "darwin" ? "macOS and short commands" : "Commands that just ended";
// How many programs' own words for themselves are kept.
const SAID = 200;

const run = async (command, args, { timeout = 8000, env = {} } = {}) =>
  (
    await promisify(execFile)(command, args, {
      windowsHide: true,
      timeout,
      maxBuffer: 1 << 25,
      env: { ...process.env, LC_ALL: "C", ...env },
    })
  ).stdout;

// ---- the programs, each as [number, when it started, seconds of work so far, file, who started it, bytes of memory, path], and what
// went over the network

// Only the network cards themselves: a VPN's tunnel carries the same bytes once more, and so does what a virtual machine has.
// It writes in the console's old letters unless told, which breaks a path with an accent in it.
const ASKS = `
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ids = (Get-CimInstance -Namespace root/StandardCimv2 MSFT_NetAdapter -Filter 'HardwareInterface=TRUE' -Property DeviceID).DeviceID
$down = 0; $up = 0
foreach ($n in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
  if ($ids -contains $n.Id) { $s = $n.GetIPStatistics(); $down += $s.BytesReceived; $up += $s.BytesSent }
}
if ($ids) { "network $down $up" }
"own $PID"
"at $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
foreach ($f in "$env:HERDR_ABOUT".Split('|')) {
  if ($f) { try { "about $f|$([Diagnostics.FileVersionInfo]::GetVersionInfo($f).FileDescription)" } catch { "about $f|" } }
}
Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,KernelModeTime,UserModeTime,CreationDate,WorkingSetSize,PrivatePageCount,ExecutablePath | ForEach-Object {
  "$($_.ProcessId) $(if ($_.CreationDate) { $_.CreationDate.Ticks } else { 0 }) $(($_.KernelModeTime + $_.UserModeTime) / 10000000) $($_.ParentProcessId) $([Math]::Min($_.WorkingSetSize, $_.PrivatePageCount)) $($_.Name)|$($_.ExecutablePath)"
}`;
export function readWindows(text) {
  const [, down, up] = /^network (\d+) (\d+)/m.exec(text) ?? [],
    [, own] = /^own (\d+)/m.exec(text) ?? [],
    [, at] = /^at (\d+)/m.exec(text) ?? [];
  return {
    at: Number(at),
    network: down ? { down: Number(down), up: Number(up) } : null,
    // What a program says it is, by its path. Asked for once, in the reading after the one it was first among the busiest in.
    about: Object.fromEntries(
      [...text.matchAll(/^about ([^|\r\n]+)\|(.*?)\r?$/gm)].map(([, path, says]) => [path, says]),
    ),
    // Number 0 is what counts the time nothing runs.
    programs: text.split(/\r?\n/).flatMap((line) => {
      const [, pid, started, seconds, from, bytes, name, path] =
        /^(\d+) (\d+) ([\d.,]+) (\d+) (\d+) ([^|]+)\|(.*)$/.exec(line.trim()) ?? [];
      return pid && pid !== "0" && pid !== own
        ? [
            [
              Number(pid),
              started,
              Number(seconds.replace(",", ".")),
              name.replace(/\.exe$/i, ""),
              Number(from),
              Number(bytes),
              path,
            ],
          ]
        : [];
    }),
  };
}
// "1-02:03:04.5", "2:03.45" and what's between them.
const secondsIn = (time) => {
  const [days, rest] = time.includes("-") ? time.split("-") : [0, time];
  return Number(days) * 86_400 + rest.split(":").reduce((all, part) => all * 60 + Number(part), 0);
};
// An app's helpers count as the app: "Google Chrome Helper (Renderer)".
export const readUnixPrograms = (text) =>
  text.split("\n").flatMap((line) => {
    const [, pid, from, kb, time, path] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d:.-]+)\s+(.+?)\s*$/.exec(line) ?? [];
    return pid
      ? [
          [
            Number(pid),
            "",
            secondsIn(time),
            path.replace(/^.*\//, "").replace(/ Helper\b.*$/, ""),
            Number(from),
            Number(kb) * 1024,
            path,
          ],
        ]
      : [];
  });
// A Mac's own network cards are en0 and up. The others are tunnels, bridges and links between Apple devices.
export function readMacNetwork(text) {
  const all = [
    ...text.matchAll(/^en\d+\*?\s+\d+\s+<Link#\d+>\s+(?:[\da-f:]{17}\s+)?\d+\s+\d+\s+(\d+)\s+\d+\s+\d+\s+(\d+)/gm),
  ];
  return all.length
    ? all.reduce((sum, [, down, up]) => ({ down: sum.down + Number(down), up: sum.up + Number(up) }), {
        down: 0,
        up: 0,
      })
    : null;
}
export async function programsNow(about) {
  if (process.platform === "win32")
    return readWindows(
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ASKS], {
        env: { HERDR_ABOUT: about.join("|") },
      }),
    );
  const [list, network] = await Promise.all([
    run("ps", ["-A", "-o", "pid=,ppid=,rss=,time=,comm="]),
    process.platform === "darwin" ? run("netstat", ["-ibn"]).then(readMacNetwork, () => null) : null,
  ]);
  return { at: Date.now(), network, programs: readUnixPrograms(list) };
}

const RUNS_THEM = new Set(["herdr-core", "hc"]);
// The numbers of the programs that are your sessions': Herdr's own that runs them, and all that was started under it. Where the one that
// started a program is gone, as a shell in between often is, a tool counts as theirs, since hardly anything else here runs those.
export function ofSessions(programs) {
  const by = new Map(programs.map((one) => [one[0], one])),
    under = new Map(),
    alone = [];
  for (const one of programs) {
    const from = by.get(one[4]);
    // A number is used again once its program has ended, so one that's younger isn't what started this. 1 takes in what's left on a Mac.
    if (!from || from === one || from[0] === 1 || Number(from[1]) > Number(one[1])) alone.push(one);
    else under.set(from[0], [...(under.get(from[0]) ?? []), one]);
  }
  const own = new Set(),
    add = (all) => {
      for (const todo = [...all]; todo.length;) {
        const [pid] = todo.pop();
        if (own.has(pid)) continue;
        own.add(pid);
        todo.push(...(under.get(pid) ?? []));
      }
    },
    roots = programs.filter(([, , , file]) => RUNS_THEM.has(file));
  add(roots);
  if (roots.length) add(alone.filter(([, , , file]) => isTool(file)));
  return own;
}

// A Mac's program is called what the app it's in is.
const appOf = (path = "") => /\/([^/]+)\.app\//.exec(path)?.[1] ?? "";
// Adds up `amount` of each program, those of one name together, the most first, with the file most of it is from.
function totals(programs, amount, nameOf) {
  const by = new Map();
  for (const one of programs) {
    const n = amount(one),
      name = nameOf(one),
      { sum = 0, most = -1, file } = by.get(name) ?? {};
    by.set(name, {
      sum: sum + n,
      ...(n > most ? { most: n, file: one[3], path: one[6] } : { most, file, path: by.get(name).path }),
    });
  }
  return [...by].map(([name, { sum, file, path }]) => ({ name, file, path, sum })).sort((a, b) => b.sum - a.sum);
}

// What each program did in between and what it holds, your sessions' as one. One that's new since, by its number and when it started, did
// all of its work in between. `about` has what programs say they are, by path.
//
// A program that ended in between is in neither list, and the system still counted its work, so that's `busy` less all the others. On a
// PC that runs tests it's often the most of all: hundreds of commands that each take a moment.
export function busiest(was, now, ms, cores, { about = {}, busy = null, ended = ENDED } = {}) {
  const before = new Map((was ?? []).map(([pid, started, seconds]) => [`${pid} ${started}`, seconds])),
    own = ofSessions(now),
    ours = now.filter(([pid]) => own.has(pid)),
    others = now.filter(([pid]) => !own.has(pid)),
    did = ([pid, started, seconds]) => {
      const had = before.get(`${pid} ${started}`) ?? 0;
      return seconds >= had ? seconds - had : seconds;
    },
    share = (seconds) => Math.min(100, Math.round((100_000 * seconds) / ms / cores)),
    named = (one) => plainName(one[3], about[one[6]] || appOf(one[6])),
    shares = (all, nameOf) =>
      totals(all, did, nameOf)
        .map(({ sum, ...one }) => ({ ...one, cpu: share(sum) }))
        .filter(({ cpu }) => cpu >= 1)
        .slice(0, TOP);
  const programs = was && shares(others, named),
    over = was && busy !== null ? busy - share(now.reduce((sum, one) => sum + did(one), 0)) : 0;
  if (over >= OVER) programs.push({ name: ended, cpu: over });
  return {
    most: totals(others, (one) => one[5] ?? 0, named)
      .slice(0, HOLD)
      .map(({ sum, ...one }) => ({ ...one, bytes: sum })),
    ...(was && {
      programs: programs.sort((a, b) => b.cpu - a.cpu).slice(0, TOP),
      own: {
        cpu: share(ours.reduce((sum, one) => sum + did(one), 0)),
        of: shares(ours, (one) => one[3]).map(({ name, cpu }) => ({ name, cpu })),
      },
    }),
  };
}

// ---- the graphics card

const number = (text) =>
  text !== undefined && Number.isFinite(Number.parseFloat(text)) ? Number.parseFloat(text) : null;
// The first card, where there are more. It says "[N/A]" for what a card doesn't tell.
export function readNvidia(text) {
  const [used, memory, total, heat, watts] = text
    .split("\n")[0]
    .split(",")
    .map((one) => number(one.trim()));
  return used == null
    ? null
    : { used, memory: memory && total ? { used: memory * MB, total: total * MB } : null, heat, watts };
}
// A Mac's graphics have no memory of their own, so there's no total.
export function readMacGpu(text, macmon = "") {
  const used = number(/"Device Utilization %"=(\d+)/.exec(text)?.[1]),
    held = number(/"In use system memory"=(\d+)/.exec(text)?.[1]);
  let more = null;
  try {
    more = JSON.parse(macmon.split("\n")[0]);
  } catch {
    /* Not installed. */
  }
  return used === null
    ? null
    : {
        used,
        memory: held === null ? null : { used: held, total: null },
        heat: more?.temp?.gpu_temp_avg ?? null,
        watts: more?.gpu_power ?? null,
      };
}
async function gpuNow() {
  if (process.platform === "darwin") {
    const [own, more] = await Promise.all([
      run("ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"]).catch(() => ""),
      run("macmon", ["pipe", "-s", "1", "-i", "500"]).catch(() => ""),
    ]);
    return readMacGpu(own, more);
  }
  const asks = "utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw";
  return run("nvidia-smi", [`--query-gpu=${asks}`, "--format=csv,noheader,nounits"]).then(readNvidia, () => null);
}

// ---- all of it

function diskNow() {
  try {
    const { bsize, blocks, bavail } = statfsSync(homedir());
    let count = null;
    try {
      count = lastCount();
    } catch {}
    return { free: bavail * bsize, total: blocks * bsize, ...(count && { ours: count.all, week: count.week }) };
  } catch {
    return null;
  }
}

function kept(file) {
  try {
    const it = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(it.programs) && it.said ? it : null;
  } catch {
    return null;
  }
}
// Written whole and then put in place, as machine.mjs does. The programs' names aren't kept.
function keep(file, it) {
  const next = `${file}.${process.pid}`;
  try {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(next, JSON.stringify(it));
    replaceFile(next, file);
  } catch {
    rmSync(next, { force: true });
  }
}
const unsaid = (shown, about) => [
  ...new Set(shown.flatMap(({ file, path }) => (path && !(path in about) && !(file && isKnown(file)) ? [path] : []))),
];
export async function vitals(
  file = FILE,
  {
    clock = Date.now,
    programs = programsNow,
    gpu = gpuNow,
    count = counted,
    memory = memoryNow,
    disk = diskNow,
    cores = cpus().length,
    windows = process.platform === "win32",
    quick = false,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  } = {},
) {
  const last = kept(file),
    age = last ? clock() - last.at : Infinity;
  // One that couldn't say how fast is there to be compared with, so the next is taken however soon it's asked for.
  if (!quick && age >= 0 && age < LEAST && last.said.programs) return last.said;
  // Closer together than that, two readings say nothing of how fast.
  if (!quick && age >= 0 && age < LEAST / 2) await sleep(LEAST / 2 - age);
  // Only of what ran just now: an older path can be on a drive that's gone, and looking there holds up the whole reading.
  const asks = !quick && age >= 0 && age <= MOST ? (last.asks ?? []) : [],
    asked = Object.fromEntries(asks.map((path) => [path, ""]));
  const [here, graphics, full] = await Promise.all([quick ? null : programs(asks).catch(() => null), gpu(), memory()]),
    counts = count(),
    ms = here && last ? here.at - last.at : 0,
    was = ms >= LEAST / 2 && ms <= MOST ? last : null,
    about = { ...last?.about, ...asked, ...here?.about },
    busy = was && busyFrom(was.counts, counts),
    top = here && busiest(was && was.programs, here.programs, ms, cores, { about, busy }),
    speed = (way) => Math.max(0, Math.round(((here.network[way] - was.network[way]) * 1000) / ms));
  const said = {
    from: was && was.at, // What a share or a speed is counted from.
    at: clock(),
    cpu: busy,
    own: (was && top?.own) ?? null,
    programs: (was && top?.programs?.map(({ path: _path, ...one }) => one)) ?? null,
    most: top && top.most.map(({ path: _path, ...one }) => one),
    ram: full === null ? null : { used: Math.round((totalmem() * full) / 100), total: totalmem() },
    disk: disk(),
    network: was?.network && here.network ? { down: speed("down"), up: speed("up") } : null,
    gpu: graphics,
  };
  const words = Object.fromEntries(Object.entries(about).slice(-SAID));
  if (here)
    keep(file, {
      at: here.at,
      counts,
      network: here.network,
      programs: here.programs.map((one) => one.slice(0, 3)),
      about: words,
      // What the next reading asks of the programs shown, once each, since only Windows' list has no names of its own.
      asks: windows ? unsaid([...(top.programs ?? []), ...top.most], about) : [],
      said,
    });
  // What it asked may be why it failed, so that isn't asked again.
  else if (asks.length) keep(file, { ...last, about: words, asks: [] });
  return said;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  process.stdout.write(JSON.stringify(await vitals(FILE, { quick: process.argv[2] === "quick" })));
