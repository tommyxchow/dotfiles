// Loaded once in the test runner, before it starts the files. A timer inside a test can't stop a busy loop.
// Keep Node's own scheduling and both reporters: TAP is also how run-tests.sh names a failed assertion.
import { execFileSync } from "node:child_process";
import { subscribe } from "node:diagnostics_channel";
import { createWriteStream, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { relative } from "node:path";
import { run } from "node:test";
import { dot, tap } from "node:test/reporters";
export { tap as default };

function stopTree(child) {
  if (process.platform === "win32") {
    execFileSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  // The runner and all its files share a process group. Stop just this file before following its children.
  child.kill("SIGSTOP");
  const rows = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number));
  const tree = [child.pid];
  for (const parent of tree) {
    for (const [pid, ppid] of rows) if (ppid === parent) tree.push(pid);
  }
  for (const pid of tree.reverse()) {
    try {
      process.kill(pid, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
}

// run-tests.sh passes paths, never globs. Name even files still queued when the group runs out of time.
const nameOf = (file) => relative(process.cwd(), file).replaceAll("\\", "/");
// As a program the first two arguments are this script and the TAP destination. As a reporter we get only the files.
const files = process.argv.slice(import.meta.main ? 3 : 1);
const queued = new Set(files.map(nameOf));
const budget = Number(process.env.NODE_FILE_BUDGET);
// The seconds in which any file waited for room on this computer (herdr-app/test/room.mjs), which no limit counts.
function waited() {
  try {
    return new Set(readFileSync(process.env.TEST_WAITED, "utf8").trim().split("\n")).size;
  } catch {
    return 0;
  }
}
const timeLeft = () => (budget > 0 ? Math.max(0, budget + waited() - process.uptime()) : Infinity);
// Does it once so many seconds have gone by, not counting those. `timer.stop()` ends it.
function after(seconds, does, { holds = true } = {}) {
  const timer = { stop: () => clearTimeout(timer.id) };
  const wait = (more, counted) => {
    timer.id = setTimeout(() => {
      const now = waited();
      if (now > counted) wait(now - counted, now);
      else does();
    }, more * 1000);
    if (!holds) timer.id.unref();
  };
  wait(seconds, waited());
  return timer;
}
function reportQueue() {
  for (const name of queued) console.log(`\n::error::${name} didn't start: the run was out of time`);
  if (queued.size) process.exitCode = 1;
  queued.clear();
}
if (budget > 0) after(timeLeft(), reportQueue, { holds: false });

subscribe("child_process", ({ process: child }) => {
  child.once("spawn", () => {
    const file = child.spawnargs.at(-1);
    if (!file.endsWith(".test.mjs")) return;
    const name = nameOf(file);
    const remaining = timeLeft();
    if (!remaining) {
      reportQueue();
      // Node continues taking files off its queue. Stop each as it starts, before it runs test code.
      child.kill("SIGKILL");
      return;
    }
    queued.delete(name);
    const began = process.uptime();
    const limit = Number(process.env.NODE_FILE_LIMIT ?? 600);
    // Name slow files even if they started too late for their full allowance before GitHub stops the step.
    const slow = setTimeout(() => console.log(`\n${name} still running after 180s`), 180_000);
    const timer = after(Math.min(limit, remaining), () => {
      // With how long it had, or one cut at the end of a long run reads as one that hangs.
      const reason =
        remaining < limit
          ? `didn't finish: the run was out of time, ${Math.round(process.uptime() - began)}s after it started`
          : `hung: stopped after ${limit}s`;
      console.log(`\n::error::${name} ${reason}`);
      process.exitCode = 1;
      // An exited process no longer owns its PID. A program it started can still hold either pipe open.
      if (child.exitCode !== null || child.signalCode !== null) {
        child.stdout.destroy();
        child.stderr.destroy();
        return;
      }
      try {
        stopTree(child);
      } catch (error) {
        console.error(`Could not stop everything started by ${name}: ${error.message}`);
        child.kill("SIGKILL");
      }
    });
    child.once("close", () => {
      // For test-seconds, which `github-tests.mjs seconds` fills from these.
      if (process.env.CI) console.log(`\ntook ${(process.uptime() - began).toFixed(1)}s ${name}`);
      clearTimeout(slow);
      timer.stop();
    });
  });
});

// Node's CLI sorts by path. run() keeps the slowest files first within each Linux part.
if (import.meta.main) {
  // A file per core. With eight on GitHub's four, 14 of the panels' files took 93s together and the slowest 60s. With four they took 95s
  // and the slowest 31s, so the others only waited for a core while their own time limit ran (2027-01-01).
  const results = run({ files, concurrency: availableParallelism() });
  results.on("test:summary", ({ success }) => {
    if (!success) process.exitCode = 1;
  });
  results.compose(tap).pipe(createWriteStream(process.argv[2]));
  results.compose(dot).pipe(process.stdout);
}
