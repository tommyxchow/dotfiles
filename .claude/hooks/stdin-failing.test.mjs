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
import { bin, decision, feed, feedBeside, here, programs, settings, told, up } from "./stdin.fixture.mjs";

const failures = {
  "doesn't start": "exit 127",
  "says it's broken": "exit 128",
  dies: "exit 1",
  "ends early and says it went well": "exit 0",
  "says half and that it went well": 'out=$("$REAL" "$@"); printf %s "${out:0:$((${#out} / 2))}"; exit 0',
};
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
