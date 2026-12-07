// Feeds each guard its input from node, the way Claude Code does. On Windows
// that pipe comes from a Windows program, where Git Bash has no /dev/stdin, so
// a guard that read `$(</dev/stdin)` saw nothing and let every command run.
// The shell suites pipe from bash, which hides that.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const guards = fs.readdirSync(here).filter((name) => name.endsWith(".sh") && !name.endsWith(".test.sh"));

function feed(guard, command) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "stdin-test-"));
  const input = JSON.stringify({ tool_name: "Bash", cwd, tool_input: { command } });
  // HC_TERMINAL_ID off, so the push guard stops before asking hc. The path
  // takes forward slashes, as the live hook command gives it, since a guard
  // finds its .jq file by the folder in that path.
  const env = { ...process.env, HC_TERMINAL_ID: "" };
  const result = spawnSync("bash", [path.join(here, guard).replaceAll("\\", "/")], { input, encoding: "utf8", env, timeout: 20000 });
  fs.rmSync(cwd, { recursive: true, force: true });
  return result;
}

for (const guard of guards) {
  test(`${guard} reads input piped from node`, () => {
    const result = feed(guard, "git push origin main; while true; do sleep 5; done");
    assert.doesNotMatch(result.stderr, /\/dev\/stdin/);
  });
}

test("the wait guard blocks a loop piped from node", () => {
  const result = feed("foreground-wait-guard.sh", "while true; do sleep 5; done");
  assert.equal(result.status, 2, result.stderr);
});
