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
fs.writeFileSync(path.join(bin, "gh"), "#!/bin/bash\n[ -z \"$GH_ASKED\" ] || : >\"$GH_ASKED\"\nprintf '## Migration\\nRun it after deploy.\\n'\n", { mode: 0o755 });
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

// The shell line settings.json runs before a command, with its hooks folder under
// a home of its own. Claude Code hands it to `sh -c` on macOS and Linux.
const settings = JSON.parse(fs.readFileSync(path.join(here, "..", "settings.json"), "utf8"));
const home = path.join(bin, "home");
fs.cpSync(here, path.join(home, ".claude", "hooks"), { recursive: true });
const shell = process.platform === "win32" ? bash : "sh";

function feed(guard, command, env = {}, files = [], tool = "Bash") {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "stdin-test-"));
  for (const file of files) fs.writeFileSync(path.join(cwd, file), "");
  const input = JSON.stringify({ tool_name: tool, cwd, tool_input: { command } });
  // HC_TERMINAL_ID off unless a case sets it, so the push guard stops before
  // asking hc. The path takes forward slashes, as the live hook command gives
  // it, since a guard finds its .jq file by the folder in that path.
  const [program, args] =
    guard === "settings"
      ? [shell, ["-c", settings.hooks.PreToolUse[0].hooks[0].command]]
      : [bash, [path.join(here, guard).replaceAll("\\", "/")]];
  const result = spawnSync(program, args, {
    input,
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: home.replaceAll("\\", "/"), HC_TERMINAL_ID: "", SHELL: "/bin/zsh", CLAUDE_CODE_SHELL: "", ...env },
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

// From here on, through the line settings.json runs, which starts a guard only
// when the command holds its words.
test("one hook stands before both shells", () => {
  assert.equal(settings.hooks.PreToolUse.length, 1);
  assert.match("PowerShell", new RegExp(`^(${settings.hooks.PreToolUse[0].matcher})$`));
  assert.match("Bash", new RegExp(`^(${settings.hooks.PreToolUse[0].matcher})$`));
});

for (const tool of ["Bash", "PowerShell"]) {
  test(`settings: a merge asks through ${tool}`, () => {
    const result = feed("settings", "gh pr merge 7 --squash", {}, [], tool);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, "ask");
  });

  test(`settings: a merge the agent has to rewrite is refused, with how, through ${tool}`, () => {
    const result = feed("settings", 'gh pr merge "$PR" --squash', {}, [], tool);
    assert.equal(result.status, 0, result.stderr);
    const { permissionDecision, permissionDecisionReason } = JSON.parse(result.stdout).hookSpecificOutput;
    assert.equal(permissionDecision, "deny");
    assert.match(permissionDecisionReason, /one plain command with the PR's number/);
  });

  test(`settings: a worker's push of main is blocked through ${tool}`, () => {
    const result = feed("settings", "git push origin main", { HC_TERMINAL_ID: "t-worker" }, [], tool);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /git push origin <sha>:main/);
  });

  for (const command of ["npm install", "npx cowsay hi", "yarn add x"]) {
    test(`settings: ${command} is blocked in a pnpm project through ${tool}`, () => {
      const result = feed("settings", command, {}, ["pnpm-lock.yaml"], tool);
      assert.equal(result.status, 2, result.stderr);
      assert.match(result.stderr, /pnpm project/);
    });
  }
}

test("settings: a delete Claude Code would ask about is blocked, at the start of a line too", () => {
  const result = feed("settings", 'cd /tmp\nrm -rf "$S"/*');
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /permission prompt/);
});

test("settings: text Claude Code can't read is blocked with no delete in it", () => {
  for (const text of ["$${HOME}", "$$(printf 1)"]) {
    const result = feed("settings", `echo "a ${text}"`);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /can't read/);
  }
});

test("settings: a Bash command that doesn't parse is blocked", () => {
  const result = feed("settings", "echo BROKEN");
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /doesn't parse/);
});

test("settings: a piped check whose exit code is used is blocked", () => {
  const result = feed("settings", "node --test a.test.mjs | tail -5 && git commit -m x");
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /set -o pipefail/);
});

test("settings: a command past the first read is still checked", () => {
  const result = feed("settings", `echo "${"é ".repeat(6000)}"; npm install`, {}, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /pnpm project/);
});

for (const tool of ["Bash", "PowerShell"]) {
  test(`settings: a worker's command for the real window is blocked through ${tool}`, () => {
    const env = { HC_TERMINAL_ID: "t-worker", HERDR_APP_HOME: "" };
    const result = feed("settings", "herdr-app do tab.close --id tb1", env, [], tool);
    assert.equal(result.status, 2, result.stderr);
    assert.match(result.stderr, /user's own window/);
  });
}

test("settings: every guard a command trips is heard", () => {
  const result = feed("settings", "npm install && git push origin main", { HC_TERMINAL_ID: "t-worker" }, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /pnpm project/);
  assert.match(result.stderr, /git push origin <sha>:main/);
});

// Claude Code drops all a hook said once its time is up, and gh waits on the network.
test("settings: a blocked push is said without asking GitHub", () => {
  const asked = path.join(bin, "asked").replaceAll("\\", "/");
  const result = feed("settings", "gh pr merge 7; git push origin main", { HC_TERMINAL_ID: "t-worker", GH_ASKED: asked });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /git push origin <sha>:main/);
  assert.ok(!fs.existsSync(asked), "it asked gh");
  // The same fake gh does leave its mark when it's asked.
  feed("settings", "gh pr merge 7", { GH_ASKED: asked });
  assert.ok(fs.existsSync(asked));
});

// A pull changes the settings, a link into the repo, at once, but only install.sh links a new hook.
test("settings: the repo's own guards stand in until the installer links guards.sh", () => {
  const fresh = path.join(bin, "fresh");
  fs.mkdirSync(path.join(fresh, ".claude"), { recursive: true });
  fs.symlinkSync(path.join(here, "..", "settings.json"), path.join(fresh, ".claude", "settings.json"), "file");
  const result = feed("settings", "npm install", { HOME: fresh.replaceAll("\\", "/") }, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /pnpm project/);
});

test("settings: with no guards anywhere the command runs, whatever the folder holds", () => {
  const result = feed("settings", "npm install", { HOME: path.join(bin, "nobody").replaceAll("\\", "/") }, ["pnpm-lock.yaml"]);
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
});

test("settings: an ordinary command runs with nothing said", () => {
  const result = feed("settings", "git status --short && ls");
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
});
