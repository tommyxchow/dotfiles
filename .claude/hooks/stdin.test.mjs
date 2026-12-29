// Feeds each guard its input from node, the way Claude Code does. On Windows
// that pipe comes from a Windows program, where Git Bash has no /dev/stdin, so
// a guard that read `$(</dev/stdin)` saw nothing and let every command run.
// The shell suites pipe from bash, which hides that. Each guard that can
// block or ask is also checked to do so here, so no other broken read passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../herdr-app/test/temp-folder.mjs";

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
const bin = tempFolder("stdin-test-bin-");
fs.writeFileSync(
  path.join(bin, "gh"),
  '#!/bin/bash\n[ -z "$GH_ASKED" ] || : >"$GH_ASKED"\necho \'{"body":"## Migration","changedFiles":0,"files":[]}\'\n',
  { mode: 0o755 },
);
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
fs.writeFileSync(
  path.join(bin, "zsh"),
  "#!/usr/bin/env bash\ngrep -q BROKEN && echo 'zsh: parse error near BROKEN' >&2\nexit 0\n",
  { mode: 0o755 },
);
process.on("exit", () => fs.rmSync(bin, { recursive: true, force: true }));

// The shell line settings.json runs before a command, with its hooks folder under
// a home of its own. Claude Code hands it to `sh -c` on macOS and Linux.
const settings = JSON.parse(fs.readFileSync(path.join(here, "..", "settings.json"), "utf8"));
const home = path.join(bin, "home");
fs.cpSync(here, path.join(home, ".claude", "hooks"), { recursive: true });
const shell = process.platform === "win32" ? bash : "sh";

// A guard once vanished with exit 0 and no stderr on Windows. Keep the last
// line outside its process, since even an EXIT trap may never run. No commands.
// Skip the -c wrapper. Bash 3.2 only sets $0 to the script name after BASH_ENV.
const trace = path.join(bin, "trace");
fs.writeFileSync(
  trace,
  `case "$-" in *c*) return ;; esac
unset BASH_ENV
exec 9>>"$GUARD_LINES"
set -T
trap 'if [ "$BASH_SUBSHELL" = 0 ]; then echo "\${0##*/}:$LINENO" >&9; fi' DEBUG
`,
);

// Everything a hook answered, for a failed check's message.
const told = ({ status, signal, error, stdout, stderr, last }) =>
  `exit ${status ?? signal ?? error}, stdout: ${stdout || "(nothing)"}, stderr: ${stderr || "(nothing)"}${last ? `, last guard line: ${last}` : ""}`;

function decision(result) {
  assert.equal(result.status, 0, told(result));
  try {
    return JSON.parse(result.stdout).hookSpecificOutput;
  } catch {
    return assert.fail(`no decision, or a cut one: ${told(result)}`);
  }
}

function feed(...given) {
  const { program, args, options, cwd } = hookRun(...given);
  const lines = path.join(cwd, "guard-lines");
  if (given[0] === "settings") {
    options.env.BASH_ENV = trace.replaceAll("\\", "/");
    options.env.GUARD_LINES = lines.replaceAll("\\", "/");
  }
  const result = spawnSync(program, args, options);
  if (fs.existsSync(lines)) result.last = fs.readFileSync(lines, "utf8").trim().split("\n").at(-1);
  fs.rmSync(cwd, { recursive: true, force: true });
  return result;
}

// The same without holding up the others, for the many runs with a failing program.
async function feedBeside(...given) {
  const { program, args, options, cwd } = hookRun(...given);
  const child = spawn(program, args, options);
  const result = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) child[name].setEncoding("utf8").on("data", (text) => (result[name] += text));
  // A hook that ends without reading its input closes the pipe.
  child.stdin.on("error", () => {});
  child.stdin.end(options.input);
  [result.status, result.signal] = await new Promise((done, failed) => {
    child.on("error", failed);
    child.on("close", (...how) => done(how));
  });
  fs.rmSync(cwd, { recursive: true, force: true });
  return result;
}

function hookRun(guard, command, env = {}, files = [], tool = "Bash", raw = undefined) {
  const cwd = tempFolder("stdin-test-");
  for (const file of files) fs.writeFileSync(path.join(cwd, file), "");
  const input = JSON.stringify({ tool_name: tool, cwd, tool_input: { command } });
  // HC_TERMINAL_ID off unless a case sets it, so the push guard stops before
  // asking hc. The path takes forward slashes, as the live hook command gives
  // it, since a guard finds its .jq file by the folder in that path.
  const [program, args] =
    guard === "settings"
      ? [shell, ["-c", settings.hooks.PreToolUse[0].hooks[0].command]]
      : [bash, [path.join(here, guard).replaceAll("\\", "/")]];
  const options = {
    input: raw ?? input,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      HOME: home.replaceAll("\\", "/"),
      HC_TERMINAL_ID: "",
      SHELL: "/bin/zsh",
      CLAUDE_CODE_SHELL: "",
      ...env,
    },
    // What Claude Code gives it. A full computer can start no program for 20 seconds.
    timeout: settings.hooks.PreToolUse[0].hooks[0].timeout * 1000,
  };
  return { program, args, options, cwd };
}

for (const command of [
  'git ls-files | xargs grep -ln "gh pr merge"',
  'git ls-files | xargs rg -n "gh pr merge"',
  'git ls-files | xargs sed -n "/gh pr merge/p"',
  "git ls-files | xargs grep -l mergePullRequest",
  "rg -l merge docs | xargs rg -n 'pr merge'",
  'echo 7 | xargs -I{} gh pr comment {} --body "ready to merge"',
  "echo 7 | xargs -I{} gh api repos/o/r/pulls/{}/merge",
  "rg -n mergePullRequest src; gh api graphql -f query='query { viewer { login } }'",
  "git commit -m 'Handle mergePullRequest'; gh api graphql -f query='query { viewer { login } }'",
  `eval "echo 'pr is ready to merge'"`,
  "grep -rn pr merge",
  "echo pr merge",
  "printf pr merge",
]) {
  test(`settings: a mention is not a merge: ${command}`, () => {
    const result = feed("settings", command);
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
  });
}

test("settings: an ambiguous PowerShell here-string still stops", () => {
  const result = feed("settings", "git commit -m @'\nIt's ready\ng pr merge 7\n'@", {}, [], "PowerShell");
  assert.equal(decision(result).permissionDecision, "deny", told(result));
});

test("settings: the projects path doesn't start a PR check for a local merge", async () => {
  const raw = JSON.stringify({
    transcript_path: "/home/example/.claude/projects/menu/turn.jsonl",
    tool_name: "Bash",
    tool_input: { command: "git merge origin/main" },
  });
  const result = feed("settings", "", {}, [], "Bash", raw);
  assert.equal(result.last?.startsWith("merge-guard.sh:") ?? false, false, told(result));
  const start = path.join(bin, "jq-fails");
  fs.writeFileSync(start, "jq() { exit 1; }\n");
  for (const guard of ["settings", "merge-guard.sh"]) {
    const checked = await feedBeside(
      guard,
      "",
      { BASH_ENV: start.replaceAll("\\", "/"), SHELL: "/bin/bash" },
      [],
      "Bash",
      raw,
    );
    assert.deepEqual([checked.status, checked.stdout, checked.stderr], [0, "", ""], told(checked));
  }
});

test("a malformed hook still stops a merge before the tool_input key", () => {
  const raw = '{"command":"gh pr merge 7","tool_input":}';
  for (const guard of ["settings", "merge-guard.sh"]) {
    const result = feed(guard, "", {}, [], "Bash", raw);
    assert.equal(decision(result).permissionDecision, "deny", told(result));
  }
});

test("settings: an impatient GitHub watch shows the minute interval", () => {
  const result = feed("settings", "gh pr checks 8 --watch --fail-fast");
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /--interval 60/);
});

for (const guard of guards) {
  test(`${guard} reads input piped from node`, () => {
    const result = feed(guard, "git push origin main; while true; do sleep 5; done");
    assert.doesNotMatch(result.stderr, /\/dev\/stdin/);
  });
}

test("the push guard blocks a worker's push of main piped from node", () => {
  const result = feed("push-guard.sh", "git push origin main", { HC_TERMINAL_ID: "t-worker" });
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /git push origin <sha>:main/);
});

// From here on, through the line settings.json runs, which starts a guard only
// when the command holds its words.
test("one hook stands before both shells", () => {
  for (const tool of ["PowerShell", "Bash", "Edit", "Write"]) {
    const matches = settings.hooks.PreToolUse.filter(({ matcher }) => new RegExp(`^(${matcher})$`).test(tool));
    assert.equal(matches.length, 1, tool);
    assert.equal(matches[0], settings.hooks.PreToolUse[["Bash", "PowerShell"].includes(tool) ? 0 : 1]);
  }
});

for (const [tool, command] of [
  ["PowerShell", String.raw`& "C:\Program Files\GitHub CLI\gh.exe" pr merge 7`],
  ["PowerShell", "cmd /c gh pr merge 7"],
  ["Bash", 'gh pr "merge" 7'],
  ["Bash", '"gh" "pr" merge 7'],
  ["Bash", "gh 'api' -X PUT repos/example/menu/pulls/7/merge"],
]) {
  test(`settings: direct merge checks the PR through ${command}`, () => {
    const result = feed("settings", command, {}, [], tool);
    const answer = decision(result);
    assert.equal(answer.permissionDecision, "ask", told(result));
    assert.match(answer.permissionDecisionReason, /PR 7/);
  });
}

for (const command of [
  'cmd.exe /d /c "gh pr merge 7"',
  "eval 'gh pr merge 7'",
  "echo 7 | xargs gh pr merge",
  "alias g=gh; g pr merge 7",
  "alias finish='gh pr merge'; finish 7",
  "$G pr merge 7",
  "G=gh; $G pr merge 7",
  "$(which gh) pr merge 7",
  "gh api graphql -f query='mutation { mergePullRequest(input: $input) { clientMutationId } }'",
  "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: $input) { clientMutationId } }'",
  "printf '%s' 'mutation { mergePullRequest(input: $input) { clientMutationId } }' | gh api graphql --input -",
  "gh pr merge 7; echo 8 | xargs gh pr merge",
]) {
  test(`settings: indirect merge needs a plain command: ${command}`, () => {
    const result = feed("settings", command);
    const answer = decision(result);
    assert.equal(answer.permissionDecision, "deny", told(result));
    assert.match(answer.permissionDecisionReason, /one plain command/);
  });
}

test("settings: indirect merges stop even when the hooks folder is missing", () => {
  const env = { HOME: tempFolder("hooks-missing-").replaceAll("\\", "/") };
  try {
    for (const cmd of [
      "$G pr merge 7",
      "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: $input) }'",
    ]) {
      const result = feed("settings", cmd, env);
      assert.equal(result.status, 2, told(result));
    }
  } finally {
    fs.rmSync(env.HOME, { recursive: true, force: true });
  }
});

test("settings: indirect merge checks leave messages and read-only GraphQL alone", () => {
  for (const command of [
    "gh api graphql -f query='query { viewer { login } }'",
    "gh api graphql -f query='mutation { disablePullRequestAutoMerge(input: $input) { clientMutationId } }'",
    "git commit -m 'Handle gh api graphql mergePullRequest and gh pr merge'",
    "printf '%s' 'gh pr merge 7'",
  ]) {
    const result = feed("settings", command);
    assert.equal(result.status, 0, told(result));
    assert.equal(result.stdout, "", told(result));
  }
});

for (const tool of ["Bash", "PowerShell"]) {
  test(`settings: a merge asks through ${tool}`, () => {
    const result = feed("settings", "gh pr merge 7 --squash", {}, [], tool);
    assert.match(result.last ?? "", /^merge-guard\.sh:\d+$/, `missing merge guard trace: ${told(result)}`);
    assert.equal(decision(result).permissionDecision, "ask", told(result));
  });

  test(`settings: a merge the agent has to rewrite is refused, with how, through ${tool}`, () => {
    const result = feed("settings", 'gh pr merge "$PR" --squash', {}, [], tool);
    const { permissionDecision, permissionDecisionReason } = decision(result);
    assert.equal(permissionDecision, "deny");
    assert.match(permissionDecisionReason, /one plain command with the PR's number/);
  });

  test(`settings: a worker's push of main is blocked through ${tool}`, () => {
    const result = feed("settings", "git push origin main", { HC_TERMINAL_ID: "t-worker" }, [], tool);
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /git push origin <sha>:main/);
  });

  test(`settings: pnpm is blocked in a Bun project through ${tool}`, () => {
    const result = feed("settings", "pnx cowsay hi", {}, ["bun.lock"], tool);
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /Bun project/);
  });

  for (const command of ["npm install", "npx cowsay hi", "yarn add x"]) {
    test(`settings: ${command} is blocked in a pnpm project through ${tool}`, () => {
      const result = feed("settings", command, {}, ["pnpm-lock.yaml"], tool);
      assert.equal(result.status, 2, told(result));
      assert.match(result.stderr, /pnpm project/);
    });
  }
}

test("settings: a delete Claude Code would ask about is blocked, at the start of a line too", () => {
  const result = feed("settings", 'cd /tmp\nrm -rf "$S"/*');
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /permission prompt/);
});

for (const [command, plain] of [
  ["RM *", "rm *"],
  ['Rm -f "$D"/*', 'rm -f "$D"/*'],
  ["rM C:/work/../file", "rm C:/work/../file"],
  ["RMDIR $D/", "rmdir $D/"],
  ["command /bin/rmDir *", "rmdir *"],
  ["bash -c '\"Rm\" *'", "rm *"],
  ["f(){ bash x; grep -c y; Rm file; }", "f(){ bash x; grep -c y; rm file; }"],
  ['bash -c "ls"; RM file; bash -c "\\$BIN/run"', 'bash -c "ls"; rm file; bash -c "\\$BIN/run"'],
  ["rm.exe *", "rm *"],
  ["RM.EXE\t*", "rm *"],
  ["C:/tools/rm.exe *", "rm *"],
  [String.raw`"C:\Program Files\bin\Rm.Exe" *`, "rm *"],
  ["'rm.exe' *", "rm *"],
  ['"rm.exe" "$D"/*', 'rm "$D"/*'],
  ["env /bin/rmdir.exe C:/work/../file", "rmdir C:/work/../file"],
  ["bash -c 'RMDIR.EXE $D/'", "rmdir $D/"],
  ["rm.exe -- --help *", "rm *"],
  ['rm.exe "--" --help *', "rm *"],
  ["f(){ bash x; grep -c y; RM.EXE file; }", "f(){ bash x; grep -c y; rm file; }"],
]) {
  test(`settings: the executable gets the same refusal as the plain command: ${command}`, () => {
    const expected = feed("rm-guard.sh", plain);
    assert.equal(expected.status, 2, told(expected));
    for (const hook of ["settings", "rm-guard.sh"]) {
      const result = feed(hook, command, { SHELL: "/bin/bash" });
      assert.deepEqual([result.status, result.stderr], [2, expected.stderr], told(result));
    }
  });
}

test("both hooks: uppercase names in arguments, messages and variables are text", () => {
  for (const command of [
    "grep -c 'RM *' file",
    "echo 'Rm \"$D\"/*'",
    `echo 'bash -c "ls"; RM file; bash -c "\\$BIN/run"'`,
    'git commit -m "describe RMDIR *"',
    'RM="example"; echo "$RM" *',
    "RMDIR_TARGET=old; echo $RMDIR_TARGET/*",
    "git RM *",
    "TERM *",
    "RM --version",
    "Rm --help *",
    "RMDIR /tmp/example",
  ]) {
    for (const hook of ["settings", "rm-guard.sh"]) {
      const result = feed(hook, command, { SHELL: "/bin/bash" });
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], `${command}: ${told(result)}`);
    }
  }
});

test("settings: the executable check leaves harmless words and literal stars alone", () => {
  for (const command of [
    "grep -c 'rm.exe *' file",
    'rg -c "RM.EXE *" file',
    `echo '"C:/tools/rm.exe" *'`,
    "cat <<'NOTE'\nrm.exe *\nNOTE",
    "firm.exe *",
    "rm.exe --help *",
    'rm.exe "--help" *',
    "RM.EXE * --version",
    'rm.exe "*"',
    'rm.exe "${DIR:?}"/*',
  ]) {
    const result = feed("settings", command, { SHELL: "/bin/bash" });
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], `${command}: ${told(result)}`);
  }
});

// A long heredoc with a few multibyte characters and the same fragments as
// two shell scripts around a delete used up the hook's whole 45 seconds.
for (const [kb, width] of [
  [25, 80],
  [33, 256],
]) {
  test(`settings: a ${kb} KB heredoc mentioning rm finishes in half the hook timeout`, () => {
    const line = "A sample line for the catalog.".padEnd(width - 1) + "\n";
    const chunk = line.repeat(Math.floor((kb * 1024) / (6 * width)));
    const start = `cat <<'NOTE'\n${chunk}brush colors\n${chunk}music room\n${chunk}café\n${chunk}form letter\n${chunk}fresh fruit\n`;
    const end = "\npublic library\nNOTE";
    const command = start + "x".repeat(kb * 1024 - Buffer.byteLength(start + end)) + end;
    const before = performance.now();
    const result = feed("settings", command, { SHELL: "/bin/bash" });
    const ms = performance.now() - before;
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
    assert.ok(ms < settings.hooks.PreToolUse[0].hooks[0].timeout * 500, `${kb} KB took ${ms} ms`);
  });
}

test("settings: a 33 KB list of 40-character shell lines finishes before glob retries pile up", () => {
  const start = "cat <<'NOTE'\nalarm: ready\n";
  const line = "bash -c run".padEnd(39) + "\n";
  const end = "\nNOTE";
  const room = 33 * 1024 - start.length - end.length;
  const command = start + line.repeat(Math.floor(room / line.length)).padEnd(room) + end;
  const before = performance.now();
  const result = feed("settings", command, { SHELL: "/bin/bash" });
  const ms = performance.now() - before;
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
  // The simulated Bash 3.2 matcher took 9.5 to 14.5 seconds on this shape.
  assert.ok(ms < 5000, `33 KB list took ${ms} ms`);
});

for (const remove of ["rm", "rmdir"]) {
  test(`settings: ${remove} between two shell scripts still stops after a long heredoc`, () => {
    const command = `cat <<'NOTE'\n${"page\n".repeat(6800)}NOTE\nbash -c "echo hi"; ${remove} /tmp/example; bash -c "\\$REPO/try.sh down"`;
    const result = feed("settings", command, { SHELL: "/bin/bash" });
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /command of its own/);
  });
}

test("settings: text Claude Code can't read is blocked with no delete in it", () => {
  for (const text of ["$${HOME}", "$$(printf 1)"]) {
    const result = feed("settings", `echo "a ${text}"`);
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /can't read/);
  }
});

test("settings: a long list after a literal dollar pair needs no shell parsing", () => {
  const command = "echo '$${n}' " + "x ".repeat(30 * 1024);
  const before = performance.now();
  const result = feed("settings", command, { SHELL: "/bin/bash" });
  const ms = performance.now() - before;
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], told(result));
  assert.ok(ms < 5000, `60 KB list took ${ms} ms`);
});

test("settings: a script argument can spell a delete only after unquoting", () => {
  const command = `echo '$\${n}' ${"x".repeat(11000)}; echo -c r""m\\ *`;
  const result = feed("settings", command, { SHELL: "/bin/bash" });
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /which folder `\*`/);
});

test("settings: a bad NODE_OPTIONS leaves both deletion decisions unchanged", () => {
  for (const [command, status] of [
    ["rm -f $D/a/b", 0],
    ["rm -f $D/*", 2],
  ]) {
    const expected = feed("settings", command, { SHELL: "/bin/bash" });
    assert.equal(expected.status, status, told(expected));
    for (const NODE_OPTIONS of ["--no-such", "--require=./missing-module.cjs"]) {
      const result = feed("settings", command, { SHELL: "/bin/bash", NODE_OPTIONS });
      assert.deepEqual(
        [result.status, result.stdout, result.stderr],
        [status, expected.stdout, expected.stderr],
        told(result),
      );
    }
  }
});

if (process.platform === "win32") {
  test("settings: timing out a jq launcher stops the parser holding its output open", async (t) => {
    const folder = fs.mkdtempSync(path.join(bin, "launcher-"));
    // Like a package manager's jq.exe shim, start a second jq.exe with the
    // same arguments and inherited streams. It can outlive the launcher.
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Add-Type -OutputType ConsoleApplication -OutputAssembly $env:EXE -TypeDefinition ([Console]::In.ReadToEnd())",
      ],
      {
        env: { ...process.env, EXE: path.join(folder, "jq.exe") },
        timeout: 15000,
        input: `using System;
using System.Diagnostics;
using System.IO;
class FakeJq {
  static void Main(string[] args) {
    var self = Process.GetCurrentProcess();
    var scenario = Environment.GetEnvironmentVariable("TEST_CLEANUP");
    if (args[0] == "-NoProfile") {
      File.WriteAllText(Environment.GetEnvironmentVariable("CLEANUP_MARKER"), self.Id.ToString());
      if (scenario == "hang" || scenario == "slow") System.Threading.Thread.Sleep(22000);
      Environment.Exit(1);
    }
    if (scenario == "fast" || scenario == "slow" || scenario == "error") {
      Console.Write("e");
      if (scenario == "slow") System.Threading.Thread.Sleep(3000);
      Console.WriteLine("nd");
      if (scenario == "error") Environment.Exit(1);
      return;
    }
    if (scenario == "overflow") {
      while (true) Console.Write(new string('x', 8192));
    }
    if (args[0] != "child" && scenario == null) {
      var info = new ProcessStartInfo(self.MainModule.FileName, "child " + String.Join(" ", args));
      info.UseShellExecute = false;
      Process.Start(info).WaitForExit();
      return;
    }
    File.WriteAllText(Environment.GetEnvironmentVariable("CHILD_MARKER"), self.Id.ToString());
    Console.WriteLine("end");
    System.Threading.Thread.Sleep(22000);
  }
}`,
      },
    );
    function check(env = {}) {
      const marker = path.join(folder, `child-${env.TEST_CLEANUP ?? "launcher"}`);
      const before = performance.now();
      const result = feed("settings", "rm *", {
        SHELL: "/bin/bash",
        PATH: [folder, process.env.PATH].join(path.delimiter),
        CHILD_MARKER: marker,
        ...env,
      });
      const ms = performance.now() - before;
      assert.equal(result.status, 2, told(result));
      assert.match(result.stderr, /deletion check took too long/);
      const child = Number(fs.readFileSync(marker, "utf8"));
      assert.ok(ms < 15000, `launcher check took ${ms} ms`);
      assert.throws(() => process.kill(child, 0), { code: "ESRCH" }, `parser ${child} still running`);
    }
    check();
    // Redirect only the cleanup program in a copy. Changing SystemRoot
    // itself stops Node starting. Use the direct parser for these faults.
    const hooks = path.join(folder, ".claude", "hooks");
    fs.cpSync(here, hooks, { recursive: true });
    const guard = path.join(hooks, "rm-guard.sh");
    fs.writeFileSync(guard, fs.readFileSync(guard, "utf8").replace("process.env.SystemRoot", "process.env.TEST_ROOT"));
    const shell = path.join(folder, "System32/WindowsPowerShell/v1.0/powershell.exe");
    await t.test("a missing cleanup program still blocks within the limit", () => {
      check({ HOME: up(folder), TEST_ROOT: folder, TEST_CLEANUP: "missing" });
    });
    fs.mkdirSync(path.dirname(shell), { recursive: true });
    fs.copyFileSync(path.join(folder, "jq.exe"), shell);
    for (const scenario of ["fast", "slow", "error", "overflow"]) {
      await t.test(`parser output: ${scenario}`, () => {
        const started = path.join(folder, scenario);
        const result = feed("settings", "echo 'rm *'", {
          SHELL: "/bin/bash",
          PATH: [folder, process.env.PATH].join(path.delimiter),
          HOME: up(folder),
          TEST_ROOT: folder,
          TEST_CLEANUP: scenario,
          CLEANUP_MARKER: started,
        });
        assert.equal(result.status, ["fast", "slow"].includes(scenario) ? 0 : 2, told(result));
        if (scenario === "fast" || scenario === "error")
          assert.ok(!fs.existsSync(started), "fast check started cleanup");
        if (scenario === "slow") {
          const helper = Number(fs.readFileSync(started, "utf8"));
          assert.throws(() => process.kill(helper, 0), { code: "ESRCH" }, `helper ${helper} still running`);
        }
        if (scenario === "overflow") assert.doesNotMatch(result.stderr, /took too long/);
      });
    }
    for (const fault of ["fail", "hang"]) {
      await t.test(`cleanup fault: ${fault} still blocks within the limit`, () => {
        const started = path.join(folder, fault);
        check({ HOME: up(folder), TEST_ROOT: folder, TEST_CLEANUP: fault, CLEANUP_MARKER: started });
        assert.ok(fs.existsSync(started), "the failing cleanup never started");
      });
    }
  });
}

test("settings: a slow deletion check blocks even if it printed an answer", () => {
  const slow = path.join(bin, "slow-home");
  const hooks = path.join(slow, ".claude", "hooks");
  fs.cpSync(here, hooks, { recursive: true });
  // Outlive the assertion below: Git Bash's timeout used to report a timeout
  // only after the native jq had finished on its own.
  fs.writeFileSync(path.join(hooks, "rm-guard.jq"), '"end", (now as $start | until(now > $start + 22; .) | empty)\n');
  const before = performance.now();
  const result = feed("settings", "rm *", { SHELL: "/bin/bash", HOME: up(slow) });
  const ms = performance.now() - before;
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /deletion check took too long/);
  assert.match(result.stderr, /short.*busy.*run it again/);
  assert.ok(ms < 15000, `slow check took ${ms} ms`);
  if (process.platform === "win32") {
    // Only the jq reading the copy under this test's unique folder.
    const remaining = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Get-CimInstance Win32_Process -Filter "Name='jq.exe'" -ErrorAction Stop |
          Where-Object { $_.CommandLine -like "*$env:GUARD_TEST_FOLDER*" } | Select-Object -ExpandProperty ProcessId`,
      ],
      { encoding: "utf8", timeout: 10000, env: { ...process.env, GUARD_TEST_FOLDER: path.basename(bin) } },
    );
    assert.equal(remaining.trim(), "", `jq still running: ${remaining}`);
  }
});

test("settings: a Bash command that doesn't parse is blocked", () => {
  const result = feed("settings", "echo BROKEN");
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /doesn't parse/);
});

test("settings: a piped check whose exit code is used is blocked", () => {
  const result = feed("settings", "node --test a.test.mjs | tail -5 && git commit -m x");
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /set -o pipefail/);
});

test("settings: a command past the first read is still checked", () => {
  const result = feed("settings", `echo "${"é ".repeat(6000)}"; npm install`, {}, ["pnpm-lock.yaml"]);
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /pnpm project/);
});

for (const tool of ["Bash", "PowerShell"]) {
  test(`settings: a worker's command for the real window is blocked through ${tool}`, () => {
    const env = { HC_TERMINAL_ID: "t-worker", HERDR_APP_HOME: "" };
    const result = feed("settings", "herdr-app do tab.close --id tb1", env, [], tool);
    assert.equal(result.status, 2, told(result));
    assert.match(result.stderr, /user's own window/);
  });
}

test("settings: every guard a command trips is heard", () => {
  const result = feed("settings", "npm install && git push origin main", { HC_TERMINAL_ID: "t-worker" }, [
    "pnpm-lock.yaml",
  ]);
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /pnpm project/);
  assert.match(result.stderr, /git push origin <sha>:main/);
});

// Claude Code drops all a hook said once its time is up, and gh waits on the network.
test("settings: a blocked push is said without asking GitHub", () => {
  const asked = path.join(bin, "asked").replaceAll("\\", "/");
  const result = feed("settings", "gh pr merge 7; git push origin main", {
    HC_TERMINAL_ID: "t-worker",
    GH_ASKED: asked,
  });
  assert.equal(result.status, 2, told(result));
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
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /pnpm project/);
});

test("settings: an ordinary command runs with nothing said", () => {
  const result = feed("settings", "git status --short && ls");
  assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
});

// A step that fails never lets a command through in silence. On a full computer
// jq once didn't start, and a merge would have run with nobody asked. Each
// program the hook starts is made to fail in turn, each time it is started.
const up = (p) => p.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`);
const failures = {
  "doesn't start": "exit 127",
  "says it's broken": "exit 128",
  dies: "exit 1",
  "ends early and says it went well": "exit 0",
  "says half and that it went well": 'out=$("$REAL" "$@"); printf %s "${out:0:$((${#out} / 2))}"; exit 0',
};
const programs = Object.fromEntries(
  ["bash", "cat", "jq", "git", "node"].map((name) => [
    name,
    execFileSync(bash, ["-c", `command -v ${name}`], { encoding: "utf8" }).trim(),
  ]),
);
programs.gh = up(path.join(bin, "gh"));
programs.hc = up(path.join(bin, "hc"));

// Runs the hook with a program failing the nth time it starts, or null when it isn't started that often.
async function feedFailing(program, how, nth, command, env, files) {
  const broken = fs.mkdtempSync(path.join(bin, "broken-"));
  // Git Bash puts its own programs first on PATH, so BASH_ENV puts these before them again.
  const start = path.join(broken, "start");
  fs.writeFileSync(start, `PATH="${up(broken)}:${up(bin)}:$PATH"\n`);
  fs.writeFileSync(
    path.join(broken, program),
    `#!/bin/bash
here='${up(broken)}' REAL='${programs[program]}' n=
[ ! -f "$here/count" ] || read -r n <"$here/count"
echo $((n + 1)) >"$here/count"
[ $((n + 1)) = ${nth} ] || exec "$REAL" "$@"
${failures[how]}
`,
    { mode: 0o755 },
  );
  const result = await feedBeside(
    "settings",
    command,
    { BASH_ENV: start.replaceAll("\\", "/"), PATH: [broken, bin, process.env.PATH].join(path.delimiter), ...env },
    files,
  );
  const count = path.join(broken, "count");
  return fs.existsSync(count) && Number(fs.readFileSync(count, "utf8")) >= nth ? result : null;
}

test("settings: ordinary commands never start the deletion timer", async () => {
  for (const command of ["git status --short", 'rg "form" scripts', "rm -f /tmp/example/file.txt"]) {
    assert.equal(await feedFailing("node", "doesn't start", 1, command), null, command);
  }
});

if (process.platform === "win32") {
  for (const OSTYPE of ["msys", "cygwin"]) {
    test(`settings: Git Bash reporting ${OSTYPE} needs the Node deletion timer`, async () => {
      const result = await feedFailing("node", "doesn't start", 1, "rm *", { OSTYPE });
      assert.ok(result, "node never started");
      assert.equal(result.status, 2, told(result));
    });
  }
}

// onFailure blocks on every exit but 0, like the 127 of an sh that can't start bash.
function stopped(result, what) {
  if (result.status > 0) return;
  assert.match(decision(result).permissionDecision, /^(ask|deny)$/, `${what}: ${told(result)}`);
}

const worker = { HC_TERMINAL_ID: "t-worker", HERDR_APP_HOME: "" };
// A repo whose default branch is trunk, and one that doesn't know its default.
function repo(name, branch, known) {
  const dir = path.join(bin, name);
  const git = (...args) => execFileSync("git", ["-C", dir, ...args]);
  execFileSync("git", ["init", "-q", "-b", branch, dir]);
  git("remote", "add", "origin", "https://github.com/o/r.git");
  if (known) git("symbolic-ref", "refs/remotes/origin/HEAD", `refs/remotes/origin/${branch}`);
  return dir.replaceAll("\\", "/");
}
const trunk = repo("trunk", "trunk", true);
const main = repo("main", "main", false);
const guarded = [
  ["a merge", "gh pr merge 7 --squash", ["bash", "cat", "jq", "gh"]],
  ["a long merge", `echo "${"x".repeat(5000)}"; gh pr merge 7`, ["cat"]],
  ["npm in a Bun project", "npm install", ["bash", "cat", "jq"], {}, ["bun.lock"]],
  ["a delete", 'rm -rf "$S"/*', process.platform === "win32" ? ["jq", "node"] : ["jq"]],
  ["a piped check", "node --test a.test.mjs | tail -5 && git commit -m x", ["jq"]],
  ["a worker's push of main", "git push origin main", ["jq", "hc"], worker],
  ["a worker's push of trunk", `cd '${trunk}' && git push origin trunk`, ["git"], worker],
  ["a worker's bare push on main", `cd '${main}' && git push`, ["git"], worker],
  ["a worker's command for the real window", "herdr-app do tab.close --id tb1", ["jq", "hc"], worker],
];
const failing = guarded.flatMap(([what, command, names, ...rest]) =>
  names.map((name) => [what, command, name, ...rest]),
);
test("settings: a command is stopped when a program fails", { concurrency: 4 }, async (t) => {
  const each = failing.map(([what, command, program, env, files]) =>
    t.test(`${what} when ${program} fails`, async () => {
      // The one with no trace is enough for jq's lists, which all end the same way.
      const hows = /merge|trunk|bare/.test(what) ? Object.keys(failures) : ["ends early and says it went well"];
      for (const how of hows) {
        let nth = 1;
        for (let result; (result = await feedFailing(program, how, nth, command, env, files)); nth++)
          stopped(result, `${program} ${how}, start ${nth}`);
        assert.ok(nth > 1, `${program} never started`);
      }
    }),
  );
  await Promise.all(each);
});

test("settings: a silent exit blocks the merge and names the stopped guard without its command", () => {
  const broken = path.join(bin, "silent-home");
  const hooks = path.join(broken, ".claude", "hooks");
  fs.cpSync(here, hooks, { recursive: true });
  fs.writeFileSync(path.join(hooks, "merge-guard.sh"), "#!/bin/bash\nprivate=FAKE-PRIVATE\nexit 0\n");
  const result = feed("settings", "gh pr merge 7", { HOME: broken.replaceAll("\\", "/") });
  assert.equal(result.status, 2, told(result));
  assert.match(result.stderr, /merge-guard\.sh stopped partway with exit 0\b/);
  assert.doesNotMatch(told(result), /FAKE-PRIVATE/);
});

test("settings: a merge is stopped when a guard's file is missing, empty or cut", () => {
  const broken = path.join(bin, "broken-home");
  for (const file of ["guards.sh", "merge-guard.sh", "merge-guard.jq", "shell-words.jq"]) {
    for (const how of ["missing", "empty", "cut"]) {
      fs.cpSync(here, path.join(broken, ".claude", "hooks"), { recursive: true });
      const target = path.join(broken, ".claude", "hooks", file);
      const lines = fs.readFileSync(target, "utf8").split("\n");
      if (how === "missing") fs.rmSync(target);
      else fs.writeFileSync(target, how === "empty" ? "" : lines.slice(0, lines.length / 2).join("\n"));
      stopped(feed("settings", "gh pr merge 7", { HOME: broken.replaceAll("\\", "/") }), `${file} ${how}`);
      fs.rmSync(broken, { recursive: true, force: true });
    }
  }
});

test("settings: with no hooks folder, a merge is blocked and the word alone doesn't", () => {
  const env = { HOME: path.join(bin, "no-home").replaceAll("\\", "/") };
  for (const command of ["gh pr merge 7", "cd x\ngh pr merge 7"])
    assert.equal(feed("settings", command, env).status, 2, command);
  const result = feed("settings", "git commit -m 'keep the highlight after a merge'", env);
  assert.deepEqual([result.status, result.stdout], [0, ""], told(result));
});

test("settings: a command that arrives cut off is blocked", () => {
  for (const input of ["", '{"tool_name":"Bash","tool_input":{"command":"gh pr me'])
    assert.equal(feed("settings", "", {}, [], "Bash", input).status, 2);
});

// The exits a script can't turn into a block itself, like a hook that can't start or runs out of time.
test("settings: Claude Code blocks when the hook itself fails", () => {
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].onFailure, "block");
});
