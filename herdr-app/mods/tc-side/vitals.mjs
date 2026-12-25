// What this computer is doing right now, for the card at the sidebar's foot (usage-foot.js), which runs it with Node every
// couple of seconds while the card is up and never while it isn't:
//
//   node vitals.mjs   { from, at, cpu, count, programs: [{ name, cpu }], ram: { used, total }, disk: { free, total },
//                       network: { down, up }, gpu: { used, memory: { used, total }, heat, watts } }
//   node vitals.mjs quick   the same with only what's there at once: ram, disk and gpu. The rest takes a list of every program.
//
// Shares are in percent of the whole computer, sizes in bytes, speeds in bytes a second, heat in Celsius. What a computer can't
// say is null, and the card leaves it out. The system only counts up, so a share or a speed is the difference from the reading
// before, kept in a file. The first one in a while has none to compare with, and the card asks again right away.
//
// It reads only what's built in, plus two that are used where they're already there: nvidia-smi, which comes with NVIDIA's
// driver, and macmon (MIT, brew install macmon), the only way to a Mac's heat and watts with no password.

import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { cpus, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { busyFrom, counted, memoryNow } from "./machine.mjs";

const FILE = join(homedir(), ".local", "state", "herdr-vitals.json");
// Two readings nearer than this say little, so another window's is used as it is. Two further apart say nothing of now.
const LEAST = 1000,
  MOST = 30_000;
// Twice what the card shows, since a program keeps its place there while it's among these.
const TOP = 8;
const MB = 2 ** 20;

const run = async (command, args, timeout = 8000) =>
  (
    await promisify(execFile)(command, args, {
      windowsHide: true,
      timeout,
      maxBuffer: 1 << 25,
      env: { ...process.env, LC_ALL: "C" },
    })
  ).stdout;

// ---- the programs, each as [number, when it started, seconds of work so far, name], and what went over the network

// Only the network cards themselves: a VPN's tunnel carries the same bytes once more, and so does what a virtual machine has.
const ASKS = `
$ids = (Get-CimInstance -Namespace root/StandardCimv2 MSFT_NetAdapter -Filter 'HardwareInterface=TRUE' -Property DeviceID).DeviceID
$down = 0; $up = 0
foreach ($n in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
  if ($ids -contains $n.Id) { $s = $n.GetIPStatistics(); $down += $s.BytesReceived; $up += $s.BytesSent }
}
if ($ids) { "network $down $up" }
"own $PID"
"at $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
Get-CimInstance Win32_Process -Property ProcessId,Name,KernelModeTime,UserModeTime,CreationDate | ForEach-Object {
  "$($_.ProcessId) $(if ($_.CreationDate) { $_.CreationDate.Ticks } else { 0 }) $(($_.KernelModeTime + $_.UserModeTime) / 10000000) $($_.Name)"
}`;
export function readWindows(text) {
  const [, down, up] = /^network (\d+) (\d+)/m.exec(text) ?? [],
    [, own] = /^own (\d+)/m.exec(text) ?? [],
    [, at] = /^at (\d+)/m.exec(text) ?? [];
  return {
    at: Number(at),
    network: down ? { down: Number(down), up: Number(up) } : null,
    // Number 0 is what counts the time nothing runs.
    programs: text.split(/\r?\n/).flatMap((line) => {
      const [, pid, started, seconds, name] = /^(\d+) (\d+) ([\d.,]+) (.+)$/.exec(line.trim()) ?? [];
      return pid && pid !== "0" && pid !== own
        ? [[Number(pid), started, Number(seconds.replace(",", ".")), name.replace(/\.exe$/i, "")]]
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
    const [, pid, time, path] = /^\s*(\d+)\s+([\d:.-]+)\s+(.+?)\s*$/.exec(line) ?? [];
    return pid ? [[Number(pid), "", secondsIn(time), path.replace(/^.*\//, "").replace(/ Helper\b.*$/, "")]] : [];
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
async function programsNow() {
  if (process.platform === "win32")
    return readWindows(await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ASKS]));
  const [list, network] = await Promise.all([
    run("ps", ["-A", "-o", "pid=,time=,comm="]),
    process.platform === "darwin" ? run("netstat", ["-ibn"]).then(readMacNetwork, () => null) : null,
  ]);
  return { at: Date.now(), network, programs: readUnixPrograms(list) };
}

// What each program did in between, those of one name together, the busiest first. One that's new since, by its number and when
// it started, did all of its work in between.
export function busiest(was, now, ms, cores) {
  const before = new Map(was.map(([pid, started, seconds]) => [`${pid} ${started}`, seconds])),
    by = new Map();
  for (const [pid, started, seconds, name] of now) {
    const had = before.get(`${pid} ${started}`) ?? 0,
      did = seconds >= had ? seconds - had : seconds;
    by.set(name, (by.get(name) ?? 0) + did);
  }
  return [...by]
    .map(([name, seconds]) => ({ name, cpu: Math.min(100, Math.round((100_000 * seconds) / ms / cores)) }))
    .filter(({ cpu }) => cpu >= 1)
    .sort((a, b) => b.cpu - a.cpu)
    .slice(0, TOP);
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
    return { free: bavail * bsize, total: blocks * bsize };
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
  const [here, graphics, full] = await Promise.all([quick ? null : programs().catch(() => null), gpu(), memory()]),
    counts = count(),
    ms = here && last ? here.at - last.at : 0,
    was = ms >= LEAST / 2 && ms <= MOST ? last : null,
    speed = (way) => Math.max(0, Math.round(((here.network[way] - was.network[way]) * 1000) / ms));
  const said = {
    from: was && was.at, // What a share or a speed is counted from.
    at: clock(),
    cpu: was && busyFrom(was.counts, counts),
    count: here && here.programs.length,
    programs: was && busiest(was.programs, here.programs, ms, cores),
    ram: full === null ? null : { used: Math.round((totalmem() * full) / 100), total: totalmem() },
    disk: disk(),
    network: was?.network && here.network ? { down: speed("down"), up: speed("up") } : null,
    gpu: graphics,
  };
  if (!here) return said;
  // Written whole and then put in place, as machine.mjs does. The names aren't kept.
  const next = `${file}.${process.pid}`;
  try {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(
      next,
      JSON.stringify({
        at: here.at,
        counts,
        network: here.network,
        programs: here.programs.map((one) => one.slice(0, 3)),
        said,
      }),
    );
    renameSync(next, file);
  } catch {
    rmSync(next, { force: true });
  }
  return said;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  process.stdout.write(JSON.stringify(await vitals(FILE, { quick: process.argv[2] === "quick" })));
