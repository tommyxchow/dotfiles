// Drives the tc-context add-on with a stand-in for OpenCode's API, to check that a finished turn
// saves the docs in ~/docs. Run: node --test opencode/tc-context.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = path.join(root, "bin", "docs-history.mjs");

// Runs in a process of its own, since the add-on reads the home folder from its environment.
const DRIVE = `
  const { default: plugin } = await import(process.argv[1]);
  const listeners = new Set();
  const stop = plugin.setup({
    ui: { router: { current: () => ({ type: "session", sessionID: "ses_shown" }) } },
    data: { listen: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } },
  });
  const [type, sessionID] = process.argv.slice(2);
  for (const fn of listeners) fn({ details: { type, data: { sessionID } } });
  stop();
  if (listeners.size) throw new Error("still listening after dispose");
`;

function turn(t, { type = "session.execution.succeeded", sessionID = "ses_shown", terminal }) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tc-context-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.HC_TERMINAL_ID;
  if (terminal) env.HC_TERMINAL_ID = terminal;
  const plan = path.join(home, "docs", "nav", "plan.md");
  fs.mkdirSync(path.dirname(plan), { recursive: true });
  fs.writeFileSync(plan, "one\n");
  execFileSync(process.execPath, [script, "init"], { env });
  fs.writeFileSync(plan, "two\n");
  // The installer links this name to the script; an import stands in where links need a privilege.
  const bin = path.join(home, ".local", "bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "docs-history"), `import(${JSON.stringify(new URL("../bin/docs-history.mjs", import.meta.url).href)});`);
  const add = new URL("./tc-context/tui.js", import.meta.url).href;
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", DRIVE, add, type, sessionID], { env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return execFileSync("git", ["-C", path.join(home, "docs"), "log", "-1", "--format=%B"], { env, encoding: "utf8" });
}

test("a finished turn outside the desktop app saves the docs", (t) => {
  const message = turn(t, {});
  assert.match(message, /^nav\/plan\.md changed, saved when /);
  assert.match(message, /Session: ses_shown \(OpenCode/);
});

test("an interrupted turn inside the desktop app saves them too", (t) => {
  assert.match(turn(t, { type: "session.execution.interrupted", terminal: "t-none" }), /^nav\/plan\.md changed, saved when /);
});

test("a turn still going, or one in a session this window doesn't show, saves nothing", (t) => {
  for (const event of [{ type: "session.execution.started" }, { sessionID: "ses_other" }]) {
    assert.match(turn(t, event), /^The docs as they were/);
  }
});
