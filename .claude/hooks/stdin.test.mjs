// Feeds each guard its input from node, the way Claude Code does. On Windows
// that pipe comes from a Windows program, where Git Bash has no /dev/stdin, so
// a guard that read `$(</dev/stdin)` saw nothing and let every command run.
// The shell suites pipe from bash, which hides that. Each guard that can
// block or ask is also checked to do so here, so no other broken read passes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { tempFolder } from "../../herdr-app/test/temp-folder.mjs";
import { PATIENCE } from "../../herdr-app/test/patience.mjs";
import { bin, decision, feed, feedBeside, here, settings, told, up } from "./stdin.fixture.mjs";

const guards = fs.readdirSync(here).filter((name) => name.endsWith(".sh") && !name.endsWith(".test.sh"));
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
test("settings: a slow deletion check blocks even if it printed an answer", () => {
  const slow = path.join(bin, "slow-home");
  const hooks = path.join(slow, ".claude", "hooks");
  fs.cpSync(here, hooks, { recursive: true });
  // Outlive the assertion below: Git Bash's timeout used to report a timeout
  // only after the native jq had finished on its own.
  fs.writeFileSync(path.join(hooks, "rm-guard.jq"), '"end", (now as $start | until(now > $start + 300; .) | empty)\n');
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
      { encoding: "utf8", timeout: PATIENCE, env: { ...process.env, GUARD_TEST_FOLDER: path.basename(bin) } },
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
