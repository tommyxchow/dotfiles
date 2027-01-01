// For hq, when start-worker.sh --load says the computer is full: names what holds the most memory and processor, ours apart from
// Tommy's apps, names the leftovers of ours, and words one offer a day about the rest. It ends nothing and closes nothing:
// orphans.sh can't tell for sure that no session still uses a leftover, so ending one stays a yes of Tommy's.
// Run: node holding.mjs <hq's state folder>
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

// An agent, or what one of them or Herdr started, is ours. So are the tools only agents run here: through Git Bash a process
// often has no parent left to trace. A test's browser says it's headless.
const OURS =
  /^(claude|opencode|codex|hc|hc-core|herdr[\w-]*|node|bun|deno|esbuild|bash|sh|git|timeout|python3?|vmmemwsl)$|^headless /;
// Windows' and macOS's own, which nobody can close.
const SYSTEM =
  /^(system|system idle process|registry|memory compression|svchost|msmpeng|dwm|explorer|secure system|kernel_task|windowserver)$/;
// An app of the user's stays theirs when Herdr or an agent opened it. A headless one is a test's and matches OURS first.
const APPS = /^(chrome|msedge|firefox|brave|arc|safari|google chrome|microsoft edge|code|spotify|discord|slack|steam)$/;
// A guess: less than this isn't worth an offer.
const WORTH_OFFERING = 1024 ** 3,
  SHOWN = 4,
  SAMPLE_MS = 5000;

const gb = (bytes) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;

// "pid ppid bytes cpu_ms @start_seconds name" a line, as the sampler below prints.
export function processes(text) {
  const all = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [, pid, parent, bytes, cpu, started, name] =
      /^(\d+) (\d+) (\d+) (\d+) (?:@(\d+) )?(.+)$/.exec(line.trim()) ?? [];
    // A Mac gives the whole path, where an app's helpers go by the app.
    if (pid)
      all.set(Number(pid), {
        parent: Number(parent),
        bytes: Number(bytes),
        cpu: Number(cpu),
        ...(started && { started: Number(started) }),
        system: /^\/(System|usr(?!\/local\/))\//.test(name),
        name: (/\/([^/]+)\.app\//.exec(name)?.[1] ?? name)
          .replace(/^.*\//, "")
          .replace(/\.exe$/i, "")
          .toLowerCase(),
      });
  }
  return all;
}

// Itself and everything that came from it.
function tree(all, root) {
  const found = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, { parent }] of all)
      if (!found.has(pid) && found.has(parent)) {
        found.add(pid);
        grew = true;
      }
  }
  return found;
}

// The biggest by name, ours and theirs apart.
export function holders(before, after, ms, away = "", now = Date.now() / 1000) {
  const [, start, end] = /^([1-9]\d*) ([1-9]\d*)$/.exec(away.trim()) ?? [];
  const sides = { ours: new Map(), theirs: new Map() };
  for (const [pid, one] of after) {
    let side = "theirs";
    for (let at = pid, step = 0; all(at) && step < 30; at = after.get(at).parent, step++) {
      const { name } = after.get(at);
      if (OURS.test(name)) side = "ours";
      else if (!APPS.test(name)) continue;
      break;
    }
    if (side === "theirs" && (one.system || SYSTEM.test(one.name))) continue;
    const assumed =
      side === "theirs" && one.started >= Number(start) && one.started <= Number(end) && Number(end) <= now;
    if (assumed) side = "ours";
    const sum = sides[side].get(one.name) ?? { name: one.name, bytes: 0, busy: 0 };
    if (assumed) sum.assumed = true;
    sum.bytes += one.bytes;
    sum.busy += before.has(pid) ? Math.max(0, one.cpu - before.get(pid).cpu) : 0;
    sides[side].set(one.name, sum);
  }
  function all(pid) {
    return after.has(pid);
  }
  const cores = Number(process.env.NUMBER_OF_PROCESSORS) || navigator.hardwareConcurrency;
  return Object.fromEntries(
    Object.entries(sides).map(([side, sums]) => [
      side,
      [...sums.values()].map((one) => ({ ...one, busy: Math.round((100 * one.busy) / ms / cores) })),
    ]),
  );
}

export function words({ ours, theirs }, offered) {
  const top = (list, by) => list.filter((one) => one[by]).sort((a, b) => b[by] - a[by]),
    say = (list) =>
      [
        ...top(list, "bytes")
          .filter((one) => one.bytes >= 0.1 * 1024 ** 3)
          .slice(0, SHOWN)
          .map((one) => `${one.name} ${gb(one.bytes)}`),
        ...top(list, "busy")
          .slice(0, 2)
          .map((one) => `${one.name} ${one.busy}% of the processor`),
      ].join(", ") || "nothing";
  const note = ours.some((one) => one.assumed)
    ? ". Programs started while away count as ours until shown otherwise."
    : "";
  const lines = [`holding the most, ours: ${say(ours)}${note}`, `holding the most, the user's apps: ${say(theirs)}`];
  const [biggest] = top(theirs, "bytes");
  if (!offered && biggest?.bytes >= WORTH_OFFERING)
    lines.push(
      `Offer this once today, in one line: closing ${biggest.name} would free about ${gb(biggest.bytes)}. Close nothing of theirs without a yes.`,
    );
  return { lines, offers: lines.length > 2 };
}

const run = async (program, ...args) =>
  (await promisify(execFile)(program, args, { windowsHide: true, timeout: 60000, maxBuffer: 16 * 1024 * 1024 })).stdout;

// macOS gives processor time as [dd-][hh:]mm:ss.cc and memory in KB.
export function fromPs(text, now = Math.floor(Date.now() / 1000)) {
  return text
    .split("\n")
    .map((line) => {
      const [, pid, parent, kb, time, age, name] =
        /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d:.-]+)\s+(?:([\d:-]+)\s+)?(.+)$/.exec(line) ?? [];
      if (!pid) return "";
      const seconds = (value) => {
        const [days, clock] = value.includes("-") ? value.split("-") : ["0", value];
        return Number(days) * 86400 + clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
      };
      return `${pid} ${parent} ${kb * 1024} ${Math.round(seconds(time) * 1000)} ${age ? `@${now - seconds(age)} ` : ""}${name}`;
    })
    .join("\n");
}

async function sample() {
  if (process.platform !== "win32")
    return processes(fromPs(await run("ps", "-A", "-o", "pid=,ppid=,rss=,time=,etime=,comm=")));
  // Both times are in 100 ns.
  return processes(
    await run(
      "powershell.exe",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `Get-CimInstance Win32_Process | ForEach-Object {
        $name = if ($_.CommandLine -like "*--headless*") { "headless " + $_.Name } else { $_.Name }
        $start = if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeSeconds() } else { 0 }
        "{0} {1} {2} {3:0} @{4} {5}" -f $_.ProcessId, $_.ParentProcessId, $_.WorkingSetSize, (($_.KernelModeTime + $_.UserModeTime) / 10000), $start, $name
      }`,
    ),
  );
}

// Count top-level windows, not processes: one Terminal can keep hundreds open after the consoles exit.
// No titles. The mock window's test also needs to tell a new window from one already there.
export async function visibleWindows() {
  if (process.platform !== "win32") return [];
  const rows = await run(
    "powershell.exe",
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `
$ErrorActionPreference = "Stop"
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class Windows {
  delegate bool Visit(IntPtr h, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static string[] List() {
    var found = new System.Collections.Generic.List<string>();
    if (!EnumWindows((h, data) => {
      uint pid;
      if (IsWindowVisible(h) && GetWindowThreadProcessId(h, out pid) != 0)
        found.Add(pid + " " + h);
      return true;
    }, IntPtr.Zero)) throw new Exception("Could not list windows");
    return found.ToArray();
  }
}
'@
$names = @{}
Get-Process | ForEach-Object { $names[$_.Id] = $_.ProcessName }
[Windows]::List() | ForEach-Object { "$_ " + $names[[int]($_.Split(" ")[0])] }
`,
  );
  return [...rows.matchAll(/^(\d+) (\d+) ([^\t\r\n]+)\r?$/gm)].map(([, pid, handle, name]) => ({ pid, handle, name }));
}

export const terminalWindows = (windows) =>
  windows.filter(({ name }) => /^WindowsTerminal(Preview)?$/i.test(name)).map(({ handle }) => handle);

export function windowWarnings(windows) {
  return [...Map.groupBy(windows, (window) => window.pid)]
    .filter(([, group]) => group.length > 20)
    .map(([pid, group]) => `windows ${pid} ${group.length}\t${group[0].name} has ${group.length} visible windows.`);
}

if (import.meta.main && process.argv[2] === "--windows") {
  for (const line of windowWarnings(await visibleWindows())) console.log(line);
} else if (import.meta.main) {
  const state = process.argv[2],
    here = dirname(fileURLToPath(import.meta.url)),
    orphans = () => run("bash", join(here, "orphans.sh").replaceAll("\\", "/")).catch(() => "");
  const listing = await orphans(),
    before = await sample();
  await new Promise((done) => setTimeout(done, SAMPLE_MS));
  const after = await sample();
  for (const line of listing.split("\n").filter((line) => line.startsWith("orphan ")))
    console.log(`left running by us, stop one only on a yes: ${line.trim()}`);
  const offeredFile = join(state, "holding-offered"),
    today = new Date().toLocaleDateString("sv");
  let offered = false;
  try {
    offered = readFileSync(offeredFile, "utf8").trim() === today;
  } catch {
    // None yet.
  }
  const away = await run("bash", join(here, "untouched.sh").replaceAll("\\", "/"), "--away", state).catch(() => "");
  const said = words(holders(before, after, SAMPLE_MS, away), offered);
  for (const line of said.lines) console.log(line);
  if (said.offers) writeFileSync(offeredFile, today);
}
