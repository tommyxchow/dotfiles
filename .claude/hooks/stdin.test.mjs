// Feeds each guard its input from node, the way Claude Code does. On Windows
// that pipe comes from a Windows program, where Git Bash has no /dev/stdin, so
// a guard that read `$(</dev/stdin)` saw nothing and let every command run.
// The shell suites pipe from bash, which hides that. Each guard that can
// block or ask is also checked to do so here, so no other broken read passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const guards = fs.readdirSync(here).filter((name) => name.endsWith(".sh") && !name.endsWith(".test.sh"));

// Git Bash, which Claude Code runs hooks with. On Windows a bare `bash` from
// PowerShell can be WSL's launcher, so it is found from git's own folder.
function gitBash() {
  if (process.platform !== "win32") return "bash";
  try {
    const core = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
    const bash = path.resolve(core, "..", "..", "..", "bin", "bash.exe");
    if (fs.existsSync(bash)) return bash;
  } catch {}
  return "bash";
}
const bash = gitBash();

// Stub gh, hc, and zsh, first on PATH. gh serves a PR body that names a
// migration; hc puts t-worker under a terminal labeled tc.agent=hq; zsh calls
// a script with BROKEN in it a parse error.
const bin = fs.mkdtempSync(path.join(os.tmpdir(), "stdin-test-bin-"));
fs.writeFileSync(path.join(bin, "gh"), "#!/usr/bin/env bash\nprintf '## Migration\\nRun it after deploy.\\n'\n", { mode: 0o755 });
fs.writeFileSync(
  path.join(bin, "hc"),
  `#!/usr/bin/env bash
[ "$1" = ls ] || exit 1
if [ "$2" = --label ]; then
  echo '{"terminals": [{"address": "t-hq"}]}'
else
  echo '{"terminals": [{"address": "t-worker", "parent": "t-hq"}, {"address": "t-hq"}]}'
fi
`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, "zsh"), "#!/usr/bin/env bash\ngrep -q BROKEN && echo 'zsh: parse error near BROKEN' >&2\nexit 0\n", { mode: 0o755 });
process.on("exit", () => fs.rmSync(bin, { recursive: true, force: true }));

function feed(guard, command, env = {}, files = [], tool = "Bash") {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "stdin-test-"));
  for (const file of files) fs.writeFileSync(path.join(cwd, file), "");
  const input = JSON.stringify({ tool_name: tool, cwd, tool_input: { command } });
  // HC_TERMINAL_ID off unless a case sets it, so the push guard stops before
  // asking hc. The path takes forward slashes, as the live hook command gives
  // it, since a guard finds its .jq file by the folder in that path.
  const result = spawnSync(bash, [path.join(here, guard).replaceAll("\\", "/")], {
    input,
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HC_TERMINAL_ID: "", SHELL: "/bin/zsh", CLAUDE_CODE_SHELL: "", ...env },
    timeout: 20000,
  });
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

test("the merge guard asks about a migration piped from node", () => {
  const result = feed("merge-guard.sh", "gh pr merge 7 --squash");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"permissionDecision":\s*"ask"/);
  assert.match(result.stdout, /## Migration/);
});

test("the merge guard asks about a migration merged through PowerShell", () => {
  const result = feed("merge-guard.sh", "gh pr merge 7 --squash", {}, [], "PowerShell");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"permissionDecision":\s*"ask"/);
});

test("the push guard blocks a worker's push of main piped from node", () => {
  const result = feed("push-guard.sh", "git push origin main", { HC_TERMINAL_ID: "t-worker" });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /git push origin <sha>:main/);
});

test("the pnpm guard blocks npm in a pnpm project piped from node", () => {
  const result = feed("pnpm-guard.sh", "npm install", {}, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /pnpm project/);
});

test("the shell-parse guard blocks a command that doesn't parse, piped from node", () => {
  const result = feed("shell-parse-guard.sh", "echo BROKEN");
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /doesn't parse/);
});

// These guards read only the command text, which PowerShell spells the same
// way, so each must sit under a matcher that names PowerShell too. A hook
// that matches only Bash never fires on the PowerShell tool, and merges went
// unguarded there until merge-guard moved.
test("guards for commands PowerShell can run are wired to both shells", () => {
  const settings = JSON.parse(fs.readFileSync(path.join(here, "..", "settings.json"), "utf8"));
  const matcherOf = (guard) =>
    settings.hooks.PreToolUse.find((entry) => entry.hooks.some((hook) => hook.command.includes(`/${guard}`)))?.matcher;
  for (const guard of ["merge-guard.sh", "push-guard.sh", "pnpm-guard.sh"]) {
    assert.match(matcherOf(guard) ?? "", /\bPowerShell\b/, `${guard} is wired to ${matcherOf(guard)}`);
  }
});
