// Loaded once in the test runner, before it starts the files. A timer inside a test can't stop a busy loop.
// Keep Node's own scheduling and both reporters: TAP is also how run-tests.sh names a failed assertion.
import { execFileSync } from "node:child_process";
import { subscribe } from "node:diagnostics_channel";
import { relative } from "node:path";
export { tap as default } from "node:test/reporters";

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
const queued = new Set(process.argv.slice(1).map(nameOf));
const budget = Number(process.env.NODE_FILE_BUDGET);
const timeLeft = () => (budget > 0 ? Math.max(0, budget - process.uptime()) : Infinity);
function reportQueue() {
  for (const name of queued) console.log(`\n::error::${name} didn't start: the run was out of time`);
  if (queued.size) process.exitCode = 1;
  queued.clear();
}
if (budget > 0) setTimeout(reportQueue, timeLeft() * 1000).unref();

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
    const limit = Number(process.env.NODE_FILE_LIMIT ?? 600);
    // Name slow files even if they started too late for their full allowance before GitHub stops the step.
    const slow = setTimeout(() => console.log(`\n${name} still running after 180s`), 180_000);
    const timer = setTimeout(
      () => {
        const reason = remaining < limit ? "didn't finish: the run was out of time" : `hung: stopped after ${limit}s`;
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
      },
      Math.min(limit, remaining) * 1000,
    );
    child.once("close", () => {
      clearTimeout(slow);
      clearTimeout(timer);
    });
  });
});
