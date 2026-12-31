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

// "pid ppid bytes cpu_ms name" a line, as the sampler below prints.
export function processes(text) {
  const all = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [, pid, parent, bytes, cpu, name] = /^(\d+) (\d+) (\d+) (\d+) (.+)$/.exec(line.trim()) ?? [];
    // A Mac gives the whole path, where an app's helpers go by the app.
    if (pid)
      all.set(Number(pid), {
        parent: Number(parent),
        bytes: Number(bytes),
        cpu: Number(cpu),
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
export function holders(before, after, ms) {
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
    const sum = sides[side].get(one.name) ?? { name: one.name, bytes: 0, busy: 0 };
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
  const lines = [`holding the most, ours: ${say(ours)}`, `holding the most, the user's apps: ${say(theirs)}`];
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
export function fromPs(text) {
  return text
    .split("\n")
    .map((line) => {
      const [, pid, parent, kb, time, name] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d:.-]+)\s+(.+)$/.exec(line) ?? [];
      if (!pid) return "";
      const [days, clock] = time.includes("-") ? time.split("-") : ["0", time],
        seconds = Number(days) * 86400 + clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
      return `${pid} ${parent} ${kb * 1024} ${Math.round(seconds * 1000)} ${name}`;
    })
    .join("\n");
}

async function sample() {
  if (process.platform !== "win32")
    return processes(fromPs(await run("ps", "-A", "-o", "pid=,ppid=,rss=,time=,comm=")));
  // Both times are in 100 ns.
  return processes(
    await run(
      "powershell.exe",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      'Get-CimInstance Win32_Process | ForEach-Object { $name = if ($_.CommandLine -like "*--headless*") { "headless " + $_.Name } else { $_.Name }; "{0} {1} {2} {3:0} {4}" -f $_.ProcessId, $_.ParentProcessId, $_.WorkingSetSize, (($_.KernelModeTime + $_.UserModeTime) / 10000), $name }',
    ),
  );
}

if (import.meta.main) {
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
  const said = words(holders(before, after, SAMPLE_MS), offered);
  for (const line of said.lines) console.log(line);
  if (said.offers) writeFileSync(offeredFile, today);
}
