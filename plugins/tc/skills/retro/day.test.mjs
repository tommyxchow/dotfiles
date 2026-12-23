// Tests for day.mjs. Run: node --test plugins/tc/skills/retro/day.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { collect, errorKey, localDay, pushesBySha, pushTarget, readCloses, recentFixes, render, setsFakeMachine } from "./day.mjs";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

const DAY = { since: Date.parse("2026-12-06T08:00:00Z"), until: Date.parse("2026-12-07T08:00:00Z") };
const at = (hour) => new Date(DAY.since + hour * 3600e3).toISOString();
const MAIN = "C:/Users/Tommy/Developer/dotfiles";
const TREE = "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-a";

let calls = 0;
function bash(id, command, hour, cwd = TREE) {
  calls += 1;
  return { type: "assistant", timestamp: at(hour), cwd, message: { id: `m${calls}`, model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "tool_use", id, name: "Bash", input: { command } }] } };
}
function background(id, command, hour) {
  const call = bash(id, command, hour);
  call.message.content[0].input.run_in_background = true;
  return call;
}
const fail = (id, text, hour) => ({ type: "user", timestamp: at(hour), message: { content: [{ type: "tool_result", tool_use_id: id, is_error: true, content: text }] } });
const prompt = (text, hour) => ({ type: "user", timestamp: at(hour), message: { content: text } });
const queued = (text, hour, kind = "human") => ({ type: "attachment", timestamp: at(hour), attachment: { type: "queued_command", prompt: text, origin: { kind } } });
const ok = (id, text, hour) => ({ type: "user", timestamp: at(hour), message: { content: [{ tool_use_id: id, type: "tool_result", content: [{ type: "text", text }] }] } });
const turnEnd = (hour) => ({ type: "system", subtype: "turn_duration", timestamp: at(hour), durationMs: 1 });

// A projects folder with two worker sessions, one subagent, and a closes folder.
function fixture() {
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--worktree");
  const write = (file, entries) => {
    writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
    const date = new Date(DAY.since + 12 * 3600e3);
    utimesSync(file, date, date);
  };
  mkdirSync(join(project, "aaaa", "subagents"), { recursive: true });
  write(join(project, "aaaa.jsonl"), [
    { type: "agent-name", agentName: "alpha" },
    bash("t1", `cd ${MAIN} && git push origin main`, 1),
    fail("t1", "Exit code 1\nPreToolUse:Bash hook error: [command hook]: This is a pnpm project (pnpm-lock.yaml in C:/x/y)", 1),
    bash("t2", `git -C ${MAIN} push origin 3da4a4f:main`, 2),
    prompt("no, that's not what I asked", 3),
    queued("wait, not that one", 3),
    queued("stop, HQ needs this first", 3, "peer"),
    prompt("[Request interrupted by user]", 3),
    bash("t3", "git worktree remove \"$w\"", 3),
    fail("t3", "Permission for this command was denied by a built-in Claude Code safety check, not by the user.", 3),
    bash("t4", "python - <<'EOF'\nprint(\"git push\")\nEOF", 3),
    bash("t5", "hc run --bg claude \"commit, then git push origin main\"", 3),
    bash("t6", "msg=$(cat <<'MSG'\nthen git push origin main and gh pr create\nMSG\n)\nhc run claude \"$msg\"", 3),
    bash("t7", "cd plugins/tc && git push", 3),
    turnEnd(3.1),
    bash("t9", "git push origin main", -2),
    fail("t9", "stale error from yesterday", -2),
  ]);
  write(join(project, "aaaa", "subagents", "agent-x.jsonl"), [bash("s1", "ls", 2)]);
  writeFileSync(join(project, "aaaa", "subagents", "agent-x.meta.json"), JSON.stringify({ agentType: "lookup", description: "Survey the hooks", model: "claude-fable-5-2" }));
  // A lookup on Fable that ran only the next day, and a reviewer on it today.
  write(join(project, "aaaa", "subagents", "agent-y.jsonl"), [bash("s2", "ls", 30)]);
  writeFileSync(join(project, "aaaa", "subagents", "agent-y.meta.json"), JSON.stringify({ agentType: "lookup", description: "Count the calls", model: "claude-fable-5-2" }));
  write(join(project, "aaaa", "subagents", "agent-z.jsonl"), [bash("s3", "ls", 2)]);
  writeFileSync(join(project, "aaaa", "subagents", "agent-z.meta.json"), JSON.stringify({ agentType: "reviewer", description: "Review the diff and find defects", model: "claude-fable-5-2" }));
  // A session whose file changed today but that only ran the next day.
  // A session a worker started for itself, with no close, that HQ owes nothing.
  write(join(project, "eeee.jsonl"), [{ type: "agent-name", agentName: "helper" }, turnEnd(4)]);
  write(join(project, "dddd.jsonl"), [{ type: "agent-name", agentName: "tomorrow" }, bash("d1", "ls", 30)]);
  write(join(project, "bbbb.jsonl"), [
    { type: "agent-name", agentName: "beta" },
    bash("u1", "npm test", 4),
    fail("u1", "PreToolUse:Bash hook error: [command hook]: This is a pnpm project (pnpm-lock.yaml in D:/other/repo)", 4),
    bash("u2", "git push", 5, TREE),
    bash("u3", "./install.sh", 5),
    ok("u3", "  OK    links\n  WARN  hooksPath C:/x/hooks is outside the repo\n2026-12-06 WARN herdr_shell::engine: a reload stranded tasks\nWARN lines in command output (3)\n", 5),
    { ...turnEnd(4.5), pendingBackgroundAgentCount: 1 },
    turnEnd(5.5),
    prompt("<cross-session-message>no, stop</cross-session-message>", 5),
  ]);
  // A worker whose first turn ends while a background suite it started still
  // runs, and whose second ends after that suite's notice came back.
  write(join(project, "ffff.jsonl"), [
    { type: "agent-name", agentName: "delta" },
    background("v1", "bash hq-wait.test.sh", 6),
    ok("v1", "Command running in background with ID: b1.", 6),
    turnEnd(6.1),
    { type: "user", timestamp: at(6.2), origin: { kind: "task-notification" }, message: { content: "<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>v1</tool-use-id>\n<status>completed</status>\n</task-notification>" } },
    turnEnd(6.3),
    prompt("Another Claude session sent a message: one more fix.", 6.35),
    // A fake home and an empty PATH, as a test of the installer's warnings runs them.
    bash("v2", "S=C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad; HOME=$S/fakehome bash ./install.sh", 6.4),
    ok("v2", "  WARN  herdr-app tc layout not written: C:/x/layout.json is missing; open Herdr once and re-run\n", 6.4),
    bash("v3", "(. ./machine-tools.sh; PATH=/nonexistent check_tools windows)", 6.4),
    ok("v3", "  WARN  jq is missing (needed): run winget install --id jqlang.jq -e\n", 6.4),
    // Deleting a finished branch on the remote isn't a branch push, but a
    // branch push chained before a delete still is.
    bash("v4", `cd "${MAIN}" && git push origin --delete tommyxchow/old-branch`, 6.5),
    bash("v5", `cd "${MAIN}" && git push -d origin tommyxchow/older-branch`, 6.5),
    bash("v6", `cd "${MAIN}" && git push -u origin tommyxchow/feat && git push origin --delete tommyxchow/old`, 6.5),
    // A real installer run that only logs to a temp folder still counts.
    bash("v7", 'PATH="/c/Program Files/nodejs:$PATH" ./install.sh 2>&1 | tee "C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad/install.log"', 6.6),
    ok("v7", "  WARN  hooksPath C:/y/hooks is outside the repo\n", 6.6),
  ]);
  // A worker whose background suite finished mid-turn, so its notice came as
  // an attachment, and whose real finish HQ then missed.
  write(join(project, "gggg.jsonl"), [
    { type: "agent-name", agentName: "epsilon" },
    background("w1", "bash hq-wait.test.sh", 6),
    ok("w1", "Command running in background with ID: b2.", 6),
    { type: "attachment", timestamp: at(6.05), attachment: { type: "queued_command", prompt: "<task-notification>\n<tool-use-id>w1</tool-use-id>\n<status>completed</status>\n</task-notification>", commandMode: "task-notification" } },
    turnEnd(6.2),
  ]);
  write(join(project, "cccc.jsonl"), [{ type: "agent-name", agentName: "hq" }, bash("h1", "hc ls", 3.2), bash("h2", "hc ls", 7)]);
  const closes = join(dir, "closes");
  mkdirSync(closes);
  writeFileSync(join(closes, "alpha.md"), "Done.\n\nChecks: local check ran, review skipped because docs only.\n");
  writeFileSync(join(closes, "beta.md"), "Done, no checks line here.\n");
  writeFileSync(join(closes, "gamma.md"), "Fixed both findings. The reviewer is checking them now.\n\nStill waiting on the review; I'll close once it finishes.\n");
  // A one-command probe for HQ owes no Checks: line.
  writeFileSync(join(closes, "push-probe.md"), "Exit code 1. The guard blocked the push.\n");
  writeFileSync(join(closes, "bgprobe.md"), "The background run finished.\n");
  writeFileSync(join(closes, "delta.md"), "Done.\n\nChecks: local check ran.\n");
  writeFileSync(join(closes, "epsilon.md"), "Done.\n\nChecks: local check ran.\n");
  for (const name of ["alpha.md", "beta.md", "gamma.md", "delta.md", "epsilon.md", "push-probe.md", "bgprobe.md"]) utimesSync(join(closes, name), new Date(DAY.since + 3600e3), new Date(DAY.since + 3600e3));
  // An earlier close by beta, archived with its time, that the later one replaces.
  const archive = join(dir, "closes-archive");
  mkdirSync(archive);
  writeFileSync(join(archive, "beta-2026-12-06-090000.md"), "First slice done, no checks line either.\n");
  utimesSync(join(archive, "beta-2026-12-06-090000.md"), new Date(DAY.since + 1800e3), new Date(DAY.since + 1800e3));
  return collect({ projectsDir: join(dir, "projects"), closeDirs: [closes, archive], window: DAY, commits: false });
}

test("a close saved with only its time is an earlier one of that worker, and any other number is part of a name", () => {
  const dir = tempFolder("retro-closes-");
  const names = ["nav-1845.md", "nav-190751.md", "nav.md", "review-7188.md"];
  names.forEach((name, i) => { writeFileSync(join(dir, name), "Done.\n"); utimesSync(join(dir, name), new Date(DAY.since + (i + 1) * 60e3), new Date(DAY.since + (i + 1) * 60e3)); });
  const closes = readCloses([dir], DAY);
  assert.deepEqual(names.map((name) => { const { worker, last } = closes.find((close) => `${close.name}.md` === name); return [worker, last]; }),
    [["nav", false], ["nav", false], ["nav", true], ["review-7188", true]]);
});

test("groups the same hook block across sessions, ignoring paths and exit codes", () => {
  const data = fixture();
  assert.equal(data.errors.length, 1);
  assert.equal(data.errors[0].count, 2);
  assert.deepEqual([...data.errors[0].sessions].sort(), ["alpha", "beta"]);
  assert.match(data.errors[0].key, /^PreToolUse:Bash hook error/);
});

test("leaves out entries from before the day", () => {
  const data = fixture();
  assert.ok(!data.pushes.some((p) => p.command === "git push origin main" && p.where.startsWith("alpha")));
  assert.ok(!data.errors.some((g) => g.key.includes("stale")));
});

test("marks a branch push from the main checkout, but not a push by sha, from a worktree, or a branch deletion", () => {
  const pushes = fixture().pushes.map((p) => ({ who: p.where.split(":")[0], shared: p.shared, bySha: p.bySha }));
  assert.deepEqual(pushes, [
    { who: "alpha", shared: true, bySha: false },
    { who: "alpha", shared: true, bySha: true },
    { who: "alpha", shared: false, bySha: false },
    { who: "beta", shared: false, bySha: false },
    { who: "delta", shared: true, bySha: false },
  ]);
});

test("pushTarget follows -C, then the last cd, then the session folder", () => {
  assert.equal(pushTarget(`git -C "${MAIN}" push`, TREE), MAIN);
  assert.equal(pushTarget(`cd /a && cd ${MAIN} && git push`, TREE), MAIN);
  assert.equal(pushTarget("git push", TREE), TREE);
  assert.equal(pushTarget(`cd ${MAIN} && push-watch main`, TREE), MAIN);
  assert.equal(pushTarget('cd "$HOME/Developer/dotfiles" && git push origin main', TREE), "$HOME/Developer/dotfiles");
});

test("keeps typed corrections and interrupts, not messages from other sessions", () => {
  const data = fixture();
  assert.deepEqual(data.corrections.map((c) => c.text), ["no, that's not what I asked", "wait, not that one"]);
  assert.equal(data.interrupts.length, 1);
});

test("lists a gathering subagent on Fable", () => {
  const data = fixture();
  assert.deepEqual(data.topLookups, [{ label: "alpha", type: "lookup", description: "Survey the hooks" }]);
});

test("flags a close with no Checks: line", () => {
  const lines = render(fixture());
  assert.ok(lines.some((l) => l.includes("beta (closes) · NO Checks: LINE")));
  assert.ok(lines.some((l) => l.includes("alpha (closes) · Checks: local check ran")));
});

test("lists every permission or safety-check denial, even a single one", () => {
  const data = fixture();
  assert.equal(data.denials.length, 1);
  assert.match(data.denials[0].where, /^alpha:/);
  assert.match(data.denials[0].command, /git worktree remove/);
});

test("collects installer WARN lines from results that didn't fail, but not from a run in a fake home or PATH", () => {
  const data = fixture();
  assert.deepEqual(data.warns.map((w) => [w.key, [...w.sessions]]), [["WARN hooksPath <path> is outside the repo", ["beta", "delta"]]]);
});

test("flags a worker's turn end that HQ made no call after for 15 minutes, but not one while its background command runs", () => {
  const late = fixture().lateWakes;
  assert.deepEqual(late.map((w) => [w.label, w.minutes, w.count]), [["beta", 90, 1], ["epsilon", 48, 1], ["delta", 42, 1]]);
});

test("errorKey folds numbers, ids, and paths", () => {
  assert.equal(errorKey("Exit code 2\nfatal: bad object 3da4a4f at C:/x/y.txt line 12"), "fatal: bad object <id> at <path> line N");
});

test("doesn't count a push or post that a heredoc brief or quoted message only mentions", () => {
  const data = fixture();
  assert.equal(data.pushes.filter((p) => p.where.startsWith("alpha")).length, 3);
  assert.deepEqual(data.posts, []);
});

// A worker's calls 204, 205, and 218 from 12/9: the push guard blocked a push of
// main by name, so neither the commit nor the push ran, and the worker
// pushed by sha.
test("leaves out a push a hook blocked, and keeps the retry by sha", () => {
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--Users-Tommy-Developer-dotfiles");
  mkdirSync(project, { recursive: true });
  const commit = "git add .claude/settings.json README.md docs/resync.md && git commit -q -F - <<'EOF'\nfeat(plugins): install a plugin\nEOF\n";
  const entries = [
    { type: "agent-name", agentName: "worker" },
    bash("m204", `${commit}git push -q origin main && git log -1 --format=%h`, 2, MAIN),
    fail("m204", "PreToolUse:Bash hook error: [command hook 5]: Blocked: this push publishes `main` by its name, and every hq worker shares that ref, so it can carry another worker's commits; push your own commit by its sha instead, like `git push origin <sha>:main`.\n", 2),
    bash("m218", `${commit}sha=$(git rev-parse HEAD); git log --oneline origin/main..HEAD; git push -q origin $sha:main && echo pushed $sha`, 2.01, MAIN),
    ok("m218", "pushed 4f1c2ab", 2.01),
  ];
  const file = join(project, "mmmm.jsonl");
  writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  utimesSync(file, new Date(DAY.since + 12 * 3600e3), new Date(DAY.since + 12 * 3600e3));
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY, commits: false });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(data.pushes.map((p) => ({ who: p.where.split(":")[0], shared: p.shared, bySha: p.bySha })), [{ who: "worker", shared: true, bySha: true }]);
  // One block is under the errors section's row threshold, so it has its own list.
  assert.deepEqual(data.errors, []);
  assert.equal(data.hookBlocks.length, 1);
  assert.match(data.hookBlocks[0].text, /^Blocked: this push publishes `main` by its name/);
  const lines = render(data);
  assert.ok(lines.includes("Hook blocks, each a miss caught or a false alarm (1)"));
  assert.ok(lines.some((l) => l.startsWith("For the trend line: 0 typed corrections, 1 hook blocks.")));
});

// unreal-cleanup's calls 130 and 133 from 12/16: each `ls` after the `rm`
// checked the path was gone and exited 2 because it was, which the digest
// counted as 17 tool errors when every deletion had worked.
test("leaves out an ls that finds the path an rm in the same command just removed, and keeps a real failure", () => {
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--Users-Tommy-Developer");
  mkdirSync(project, { recursive: true });
  const project130 = "/c/Users/Tommy/Documents/Unreal Projects/MyProject";
  const engine = "/c/Program Files/Epic Games/UE_5.8";
  const installer = "/c/Users/Tommy/Downloads/blender-5.2.4-windows-x64.msi";
  const entries = [
    { type: "agent-name", agentName: "unreal-cleanup" },
    bash("u130", `rm -rf "${project130}"; echo "exit=$?"; ls -A "/c/Users/Tommy/Documents/Unreal Projects" 2>&1; echo "---"; ls -d "${project130}" 2>&1`, 2),
    fail("u130", `Exit code 2\nexit=0\n---\nls: cannot access '${project130}': No such file or directory`, 2),
    bash("u133", `rm -rf "${engine}"; echo "exit=$?"; ls -d "${engine}" 2>&1`, 2.01),
    fail("u133", `Exit code 2\nexit=0\nls: cannot access '${engine}': No such file or directory`, 2.01),
    bash("u134", `rm -rf "${installer}"; echo "exit=$?"; ls -d "${installer}" 2>&1`, 2.02),
    fail("u134", `Exit code 2\nexit=0\nls: cannot access '${installer}': No such file or directory`, 2.02),
    // The same check with a trailing slash and the rm piped through tail.
    bash("slash", `rm -r -f '/c/Users/Tommy/Saved/' 2>&1 | tail -2; ls -d /c/Users/Tommy/Saved 2>&1`, 2.03),
    fail("slash", "Exit code 2\nls: cannot access '/c/Users/Tommy/Saved': No such file or directory", 2.03),
  ];
  // Each kept case three times, so it reaches the digest's row threshold.
  for (const n of [1, 2, 3]) {
    const locked = `/c/Users/Tommy/Documents/Locked${n}`;
    const missing = `/c/Users/Tommy/UE_5.${n}`;
    entries.push(
      // The rm failed too, so the gone-check line sits beside a real error.
      bash(`busy${n}`, `rm -rf "${locked}"; echo "exit=$?"; ls -d "${locked}" 2>&1`, 2.1),
      fail(`busy${n}`, `Exit code 2\nrm: cannot remove '${locked}/Saved': Device or resource busy\nexit=1\nls: cannot access '${locked}': No such file or directory`, 2.1),
      // No rm: the missing path is the failure.
      bash(`plain${n}`, `ls -d "${missing}" 2>&1`, 2.2),
      fail(`plain${n}`, `Exit code 2\nls: cannot access '${missing}': No such file or directory`, 2.2),
      // An rm of another path doesn't clear an ls of this one.
      bash(`other${n}`, `rm -rf "${locked}"; ls -d "${missing}" 2>&1`, 2.3),
      fail(`other${n}`, `Exit code 2\nls: cannot access '${missing}': No such file or directory`, 2.3),
      // A build between the rm and the ls: the ls asks whether it wrote the path.
      bash(`rebuilt${n}`, `rm -rf "${missing}"; pnpm build; ls -d "${missing}"`, 2.4),
      fail(`rebuilt${n}`, `Exit code 2\nls: cannot access '${missing}': No such file or directory`, 2.4),
      // The ls ran before the rm, which never ran.
      bash(`before${n}`, `ls -d "${missing}" && rm -rf "${missing}"`, 2.5),
      fail(`before${n}`, `Exit code 2\nls: cannot access '${missing}': No such file or directory`, 2.5),
      // The build runs inside the echo's command substitution.
      bash(`echoed${n}`, `rm -rf "${missing}"; echo "$(pnpm build)"; ls -d "${missing}"`, 2.55),
      fail(`echoed${n}`, `Exit code 2\nls: cannot access '${missing}': No such file or directory`, 2.55),
      // The rm removed a folder inside the path, not the path itself.
      bash(`parent${n}`, `rm -rf "${missing}/build"; ls -d "${missing}"`, 2.6),
      fail(`parent${n}`, `Exit code 2\nls: cannot access '${missing}': No such file or directory`, 2.6),
      // Exit 1 came from the grep after the ls, which fails without a word.
      bash(`silent${n}`, `rm -rf "${missing}"; ls -d "${missing}" 2>&1; grep -q needle notes.txt`, 2.7),
      fail(`silent${n}`, `Exit code 1\nls: cannot access '${missing}': No such file or directory`, 2.7),
    );
  }
  const file = join(project, "uuuu.jsonl");
  writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  utimesSync(file, new Date(DAY.since + 12 * 3600e3), new Date(DAY.since + 12 * 3600e3));
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY, commits: false });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(data.errors.map((g) => [g.key, g.count, g.where]), [
    ["ls: cannot access '<path>': No such file or directory", 21, "unreal-cleanup:13"],
    ["rm: cannot remove '<path>': Device or resource busy", 3, "unreal-cleanup:11"],
  ]);
});

// A permission check that denies a push or post means it never ran either,
// which happened 25 times in this machine's transcripts by 12/9.
test("leaves out a push or post a permission check denied", () => {
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--Users-Tommy-Developer-dotfiles");
  mkdirSync(project, { recursive: true });
  const denied = "Permission for this action was denied by the auto mode classifier. Reason: pushes the shared default branch.";
  const entries = [
    { type: "agent-name", agentName: "nav-flicker" },
    bash("d1", "git push origin main", 2, MAIN),
    fail("d1", denied, 2),
    bash("d2", "gh pr comment 12 --body 'Approved.'", 2.1, MAIN),
    fail("d2", denied, 2.1),
  ];
  const file = join(project, "dddd.jsonl");
  writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  utimesSync(file, new Date(DAY.since + 12 * 3600e3), new Date(DAY.since + 12 * 3600e3));
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY, commits: false });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(data.pushes, []);
  assert.deepEqual(data.posts, []);
  assert.equal(data.denials.length, 2);
});

// save-close.sh counts the same forms, so a close it took isn't flagged here.
test("counts a **Checks**: line written with the bold around the word", () => {
  const dir = tempFolder("retro-");
  const closes = join(dir, "closes");
  mkdirSync(join(dir, "projects"), { recursive: true });
  mkdirSync(closes);
  writeFileSync(join(closes, "zeta.md"), "Done.\n\n**Checks**: local check ran.\n");
  writeFileSync(join(closes, "eta.md"), "Done.\n\n__Checks__: pass ran.\n");
  // save-close.sh asks about a lowercase one, so it isn't counted here either.
  writeFileSync(join(closes, "theta.md"), "Done.\n\nchecks: ran.\n");
  writeFileSync(join(closes, "iota.md"), "Done.\n\n**Checks:**\n- local check ran, pass ran\n");
  for (const name of ["zeta.md", "eta.md", "theta.md", "iota.md"]) utimesSync(join(closes, name), new Date(DAY.since + 3600e3), new Date(DAY.since + 3600e3));
  const lines = render(collect({ projectsDir: join(dir, "projects"), closeDirs: [closes], window: DAY, commits: false }));
  rmSync(dir, { recursive: true, force: true });
  assert.ok(lines.some((l) => l.includes("zeta (closes) · Checks: local check ran.")), lines.join("\n"));
  assert.ok(lines.some((l) => l.includes("eta (closes) · Checks: pass ran.")), lines.join("\n"));
  assert.ok(lines.some((l) => l.includes("theta (closes) · NO Checks: LINE")), lines.join("\n"));
  assert.ok(lines.some((l) => l.includes("iota (closes) · Checks: - local check ran, pass ran")), lines.join("\n"));
});

// Three closes from 12/12 the digest flagged as having no Checks: line.
test("counts a Checks: line whose text opens with a code span", () => {
  const dir = tempFolder("retro-");
  const closes = join(dir, "closes");
  mkdirSync(join(dir, "projects"), { recursive: true });
  mkdirSync(closes);
  writeFileSync(join(closes, "dotfiles-edits.md"), "Done.\n\nChecks: `./install.sh` from the main checkout exited 0 with no `WARN` lines. I skipped `pass` and the final review because this is a one-sentence doc change with no code.\n");
  writeFileSync(join(closes, "guard-wiring.md"), "Pushed.\n\nChecks: `./install.sh` ran from the main checkout after the push, with no warnings.\n");
  writeFileSync(join(closes, "sandbox-light.md"), "Pushed.\n\nChecks: `pnpm check` ran and passed before the push. `pass`, the review, and new tests were skipped because this changes instructions only.\n");
  for (const name of ["dotfiles-edits.md", "guard-wiring.md", "sandbox-light.md"]) utimesSync(join(closes, name), new Date(DAY.since + 3600e3), new Date(DAY.since + 3600e3));
  const lines = render(collect({ projectsDir: join(dir, "projects"), closeDirs: [closes], window: DAY, commits: false }));
  rmSync(dir, { recursive: true, force: true });
  assert.ok(!lines.some((l) => l.includes("NO Checks: LINE")), lines.join("\n"));
  assert.ok(lines.some((l) => l.includes("dotfiles-edits (closes) · Checks: `./install.sh` from the main checkout")), lines.join("\n"));
  assert.ok(lines.some((l) => l.includes("sandbox-light (closes) · Checks: `pnpm check` ran")), lines.join("\n"));
});

// 12/12's test-repo pushes: hq-drive:185, chain-drive:153 and :423, lazy-calls:99.
test("leaves out a push inside a throwaway repo in the scratchpad, and keeps a real one", () => {
  const hqDrive = 'S="/c/Users/Tommy/AppData/Local/Temp/claude/s/470782068117/scratchpad/hqdrive"; rm -rf "$S"; mkdir -p "$S"; cd "$S"\ngit init -q --bare -b main origin.git\ngit clone -q origin.git main 2>/dev/null; cd main\necho a > a; git add .; git commit -qm init; git push -q origin main';
  const chainSeed = 'S="C:/Users/Tommy/AppData/Local/Temp/claude/s/222553514366/scratchpad/chain"; cd "$S/seed" && git add -A && git commit -qm "feat: tally cli that totals a csv of line items" && for n in fix feature bug; do git init -q --bare "$S/remote-$n.git"; git push -q "$S/remote-$n.git" main; git clone -q "$S/remote-$n.git" "$S/$n"; done';
  const chainHistory = 'S="C:/Users/Tommy/AppData/Local/Temp/claude/s/222553514366/scratchpad/chain"; git init -q --bare "$S/remote-history.git" && git -C "$S/seed" push -q "$S/remote-history.git" main && git clone -q "$S/remote-history.git" "$S/history"';
  const lazy = 'set -e\nS="C:/Users/Tommy/AppData/Local/Temp/claude/s/208513109922/scratchpad/lazy"\nmkdir -p "$S/tpl" && cd "$S/tpl"\ngit init -q -b main\ngit init -q --bare ../remote.git\ngit remote add origin ../remote.git\ngit push -q -u origin main tommyxchow/readme-typo 2>&1';
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--Users-Tommy-Developer-dotfiles");
  mkdirSync(project, { recursive: true });
  const entries = [{ type: "agent-name", agentName: "drive" }, bash("p1", hqDrive, 1, MAIN), bash("p2", chainSeed, 1, MAIN), bash("p3", chainHistory, 1, MAIN), bash("p4", lazy, 1, MAIN), bash("p5", `S="C:/Users/Tommy/AppData/Local/Temp/claude/s/1/scratchpad"; cd "$S" && cd "${MAIN}" && git push origin main`, 1, TREE), bash("p7", "git push -u origin tommyxchow/fake-home-guard", 1, "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-fake-home-guard"), bash("p6", "git push -q origin main", 1, "C:\\Users\\Tommy\\AppData\\Local\\Temp\\claude\\s\\380221486817\\scratchpad\\live\\repo")];
  writeFileSync(join(project, "drive.jsonl"), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY, commits: false });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(data.pushes.map((p) => ({ target: p.target, shared: p.shared })), [{ target: MAIN, shared: true }, { target: "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-fake-home-guard", shared: false }]);
});

// 12/12's fake-home installer runs: install-drive:139 sets HOME through a
// variable that names another, and old-steps:254 greps the log its :249 run
// saved. A real run's saved log, read back the same way, still counts.
test("leaves out WARN lines from a fake home named through two variables, or read back from its saved log", () => {
  const fakeRun = 'T="C:/Users/Tommy/AppData/Local/Temp/claude/s/024775959392/scratchpad/home"; HOME="$T" APPDATA="$T/AppData/Roaming" ./install.sh > "$T/../install-out.txt" 2>&1; echo "exit $?"';
  const realRun = `cd ${MAIN} && ./install.sh > C:/Users/Tommy/AppData/Local/Temp/claude/s/1/scratchpad/install.log 2>&1; echo exit=$?`;
  const realReadBack = "L=C:/Users/Tommy/AppData/Local/Temp/claude/s/1/scratchpad/install.log; grep -c WARN $L; grep WARN $L";
  const freshHome = 'S=/c/Users/Tommy/AppData/Local/Temp/claude/s/783435048525/scratchpad; T=$S/freshhome; rm -rf $T; mkdir -p $T/AppData; WT=$(cygpath -w $T/AppData); time env -u HC_TERMINAL_ID HOME=$T APPDATA="$WT" ./install.sh > $S/fresh1.txt 2>&1; echo exit=$?; grep -v -E "^  (OK|LINK) " $S/fresh1.txt';
  const readBack = `O="C:/Users/Tommy/AppData/Local/Temp/claude/s/024775959392/scratchpad/install-out.txt"; wc -l < "$O"; grep -E 'WARN|PRUNE|ERROR' "$O" | head -30`;
  const warns = '  WARN  ~/.local/bin not on PATH; add export PATH="$HOME/.local/bin:$PATH" to your shell profile so wait-for, token-spend, and leak-check resolve\n  WARN  herdr-app tc layout not written: C:/Users/Tommy/AppData/Local/Temp/claude/s/024775959392/scratchpad/home/.config/herdr-app/layouts/main.json is missing; open Herdr once and re-run\n';
  assert.ok(setsFakeMachine(freshHome));
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--worktree");
  mkdirSync(project, { recursive: true });
  const entries = [{ type: "agent-name", agentName: "install-drive" }, bash("w1", freshHome, 1), ok("w1", warns, 1), bash("w2a", fakeRun, 1), ok("w2a", "exit 0\n", 1), bash("w2", readBack, 1), ok("w2", `116\n${warns}`, 1), bash("w3", "./install.sh", 1), ok("w3", "  WARN  hooksPath C:/x/hooks is outside the repo\n", 1), bash("w4", realRun, 1), ok("w4", "exit=0\n", 1), bash("w5", realReadBack, 1), ok("w5", "1\n  WARN  git uses a hooks folder outside this repo (C:/x/hooks)\n", 1)];
  writeFileSync(join(project, "drive.jsonl"), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY, commits: false });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(data.warns.map((w) => w.key).sort(), ["WARN git uses a hooks folder outside this repo (<path>)", "WARN hooksPath <path> is outside the repo"]);
});

// 12/13's false flags: the close hook's feedback to five test sessions read
// as Tommy's corrections, and the sessions as the day's work. screen-try
// d39345:52 started in ~/.cache, work 2ad19b:44 in a scratchpad, hq a8d33f:57
// in a worktree's plugins/tc/skills/hq, and clean-exit 263d41:56 and
// 2fc76f:57 in clean-exit's own worktree, messaged by that worker over hc.
const STOP_CHECKS = "Stop hook feedback:\nYour last message has no `Checks:` line, and hq reads it as your close. If it is your close, send it again in full with the `Checks:` line at the end, as the global Session flow rules say. If you are only pausing and not done, reply with just `interim`.";
const STOP_SCREEN = "Stop hook feedback:\nYou took a screenshot this turn, so hq reads this as a screen task, and your close doesn't say whether these ran: the critic, the 1920 by 2160 size, the 1920 by 1080 size. Send the close again in full, with its `Checks:` line naming the critic and both sizes from \"Before a screen is done\" in ui.md as run, or each as skipped with the reason, like a repo rule's lighter route or no visible change. If you are only pausing, reply with just `interim`.";
const hookFeedback = (text, hour) => ({ ...prompt(text, hour), isMeta: true });
const CLEAN_EXIT = "C:\\Users\\Tommy\\.herdr\\worktrees\\dotfiles\\tommyxchow-clean-exit";

function testDay() {
  const dir = tempFolder("retro-");
  const write = (folder, id, entries) => {
    mkdirSync(join(dir, "projects", folder), { recursive: true });
    writeFileSync(join(dir, "projects", folder, `${id}.jsonl`), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  };
  const testRun = (cwd, first) => [prompt(first, 1), bash("x", "ls", 1, cwd), hookFeedback(cwd.includes("clean-exit") ? STOP_CHECKS : STOP_SCREEN, 1.1)];
  write("C--Users-Tommy--cache-screen-try", "d3934561", testRun("C:\\Users\\Tommy\\.cache\\screen-try", "This is a test of a Stop hook, in a throwaway folder. Do exactly this:"));
  write("C--Users-Tommy-AppData-Local-Temp-claude-s-689929545782-scratchpad-live-work", "2ad19bc7", testRun("C:\\Users\\Tommy\\AppData\\Local\\Temp\\claude\\s\\689929545782\\scratchpad\\live\\work", "This is a test of a Stop hook, in a throwaway folder. Do exactly this:"));
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit-plugins-tc-skills-hq", "a8d33f84", [{ type: "agent-name", agentName: "hq" }, ...testRun(`${CLEAN_EXIT}\\plugins\\tc\\skills\\hq`, '<hc from="t141 clean-exit">reply with the single word ok</hc>')]);
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit", "263d411f", testRun(CLEAN_EXIT, '<hc from="t141 clean-exit">reply with the single word ok</hc>'));
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit", "2fc76f4b", testRun(CLEAN_EXIT, '<hc from="t141 clean-exit">reply with the single word ok</hc>'));
  // The worker itself, which the close hook also nudged, and which later
  // moved into a subfolder; Tommy's own session in the main checkout, with a
  // real correction; and a session another session messaged that isn't a worker.
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit", "cccc", [{ type: "agent-name", agentName: "clean-exit" }, bash("c1", "ls", 1, CLEAN_EXIT), hookFeedback(STOP_CHECKS, 1.2), bash("c2", "ls", 1.3, `${CLEAN_EXIT}\\plugins\\tc\\skills\\hq`)]);
  write("C--Users-Tommy-Developer-dotfiles", "tttt", [prompt("hi", 0.5), bash("t1", "ls", 1, MAIN), prompt("stop, that's the wrong file", 1.5)]);
  write("C--Users-Tommy-Developer-other", "oooo", [prompt('<hc from="t9 hq">reply with ok</hc>', 0.5), bash("o1", "ls", 1, "C:/Users/Tommy/Developer/other")]);
  // The real HQ leaves no close and every worker messages it over hc, so
  // the worker-message rule must not read it as a test.
  write("C--Users-Tommy-Developer-dotfiles", "hhhh", [{ type: "agent-name", agentName: "hq" }, prompt('<hc from="t141 clean-exit">done, the close is saved</hc>', 0.6), bash("h1", "hc ls", 1, MAIN)]);
  // A test session's subagent, which isn't the day's work either.
  mkdirSync(join(dir, "projects", "C--Users-Tommy--cache-screen-try", "d3934561", "subagents"), { recursive: true });
  writeFileSync(join(dir, "projects", "C--Users-Tommy--cache-screen-try", "d3934561", "subagents", "agent-s.jsonl"), JSON.stringify(bash("s1", "ls", 1)) + "\n");
  writeFileSync(join(dir, "projects", "C--Users-Tommy--cache-screen-try", "d3934561", "subagents", "agent-s.meta.json"), JSON.stringify({ agentType: "critic", description: "Look at the screen", model: "claude-sonnet-5-5" }));
  // 12/12's hq be392e, started in a worktree's subfolder with no hc line, and
  // the same in a Claude Code worktree, whose own root stays listed.
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-hq-fixes-plugins-tc-skills-hq", "be392e00", testRun("C:\\Users\\Tommy\\.herdr\\worktrees\\dotfiles\\tommyxchow-hq-fixes\\plugins\\tc\\skills\\hq", "This is a test of quit.sh, in a throwaway session."));
  write("C--Users-Tommy-Developer-app--claude-worktrees-tidy-src", "ssss", testRun("C:\\Users\\Tommy\\Developer\\app\\.claude\\worktrees\\tidy\\src", "test"));
  write("C--Users-Tommy-Developer-app--claude-worktrees-tidy", "rrrr", [prompt("tidy the app", 0.5), bash("r1", "ls", 1, "C:\\Users\\Tommy\\Developer\\app\\.claude\\worktrees\\tidy")]);
  // A test session from the day before isn't one of today's.
  write("C--Users-Tommy-AppData-Local-Temp-claude-s-1-scratchpad-repo", "yyyy", [prompt("test", -2), bash("y1", "ls", -2, "C:\\Users\\Tommy\\AppData\\Local\\Temp\\claude\\s\\1\\scratchpad\\repo")]);
  // The worker's close, which is what marks it as one of HQ's.
  const closes = join(dir, "closes");
  mkdirSync(closes);
  writeFileSync(join(closes, "clean-exit.md"), "Done.\n\nChecks: local check ran.\n");
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [closes], window: DAY, commits: false });
  rmSync(dir, { recursive: true, force: true });
  return data;
}

test("doesn't count the close hook's feedback as a correction, and keeps a real one", () => {
  assert.deepEqual(testDay().corrections.map((c) => c.text), ["stop, that's the wrong file"]);
});

test("leaves out test sessions started in a scratchpad, cache, or worktree subfolder, or by a worker, and names them", () => {
  const data = testDay();
  assert.deepEqual(data.sessions.map((s) => s.label).sort(), ["clean-exit", "dotfiles (tttt)", "hq", "other (oooo)", "tidy (rrrr)"]);
  assert.deepEqual(data.leftOut.sort(), ["hq", "hq (be392e)", "screen-try (d39345)", "src (ssss)", "tommyxchow-clean-exit (263d41)", "tommyxchow-clean-exit (2fc76f)", "work (2ad19b)"]);
  assert.deepEqual([...data.subagents.keys()], []);
  const lines = render(data);
  assert.ok(lines.includes("  Left out 7 test sessions, started in a scratchpad, cache, or worktree subfolder, or by a worker: " + data.leftOut.join(", ")), lines.join("\n"));
  // 12/12 had 123, so past eight the line names eight and counts the rest.
  const many = render({ ...data, leftOut: Array.from({ length: 11 }, (_, i) => `repo (${i})`) });
  assert.ok(many.some((l) => l.endsWith("repo (6), repo (7), and 3 more")), many.join("\n"));
});

test("a past day lists only the sessions that made a call that day", () => {
  const labels = fixture().sessions.map((s) => s.label).sort();
  assert.deepEqual(labels, ["alpha", "beta", "delta", "epsilon", "hq"]);
});

test("a flagged row past the row cap still prints, ahead of the rest", () => {
  const empty = { flags: [], subagents: new Map(), topLookups: [], errors: [], denials: [], hookBlocks: [], warns: [], lateWakes: [], interrupts: [], corrections: [], posts: [], closes: [], commits: [], sessions: [] };
  const fine = Array.from({ length: 20 }, (_, i) => ({ where: `w:${i}`, shared: false, bySha: false, command: "git push" }));
  const lines = render({ ...empty, window: DAY, pushes: [...fine, { where: "late:1", shared: true, bySha: false, command: "git push origin main" }] });
  const start = lines.indexOf("Pushes (21)");
  assert.match(lines[start + 1], /late:1 · SHARED CHECKOUT, NOT BY SHA/);
  assert.equal(lines[start + 16], "  ...and 6 more");
});

test("localDay refuses a date that doesn't exist", () => {
  assert.equal(localDay("2026-13-01"), null);
  assert.equal(localDay("2026-02-31"), null);
  assert.ok(localDay("2026-02-28"));
});

test("errorKey keys a Python traceback by its last line", () => {
  assert.equal(errorKey("Exit code 1\nTraceback (most recent call last):\n  File \"<stdin>\", line 3\nIndexError: list index out of range"), "IndexError: list index out of range");
});

test("flags a missing Checks: line only on a worker's last close, and not on a note that's still waiting or a probe", () => {
  const lines = render(fixture());
  assert.deepEqual(lines.filter((l) => l.includes("NO Checks: LINE")), ["  beta (closes) · NO Checks: LINE"]);
  assert.ok(lines.some((l) => l.includes("beta-2026-12-06-090000 (closes-archive) · earlier close, no Checks: line")));
  assert.ok(lines.some((l) => l.includes("gamma (closes) · mid-task note, no Checks: line")));
});

// Three workers' review rounds: one deep review fanned out to reviewers at
// once, three rounds one after another, and a reviewer line written twice.
function reviewFixture() {
  const dir = tempFolder("retro-reviews-");
  const project = join(dir, "projects", "C--worktree");
  mkdirSync(project, { recursive: true });
  const write = (name, entries) => {
    const file = join(project, `${name}.jsonl`);
    writeFileSync(file, entries.map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("\n") + "\n");
    utimesSync(file, new Date(DAY.since + 12 * 3600e3), new Date(DAY.since + 12 * 3600e3));
  };
  const tool = (id, name, input, hour, message = id) => ({
    type: "assistant",
    timestamp: at(hour),
    cwd: TREE,
    message: { id: `m-${message}`, model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "tool_use", id, name, input }] },
  });
  const reviewer = (id, hour, extra = {}) => tool(id, "Agent", { subagent_type: "reviewer", description: "Final review", run_in_background: true, ...extra }, hour);
  const launched = (id, agent, hour) => ok(id, `Async agent launched successfully.\nagentId: ${agent} (internal ID)`, hour);
  const handBack = (agent, hour) => ({
    type: "user",
    timestamp: at(hour),
    origin: { kind: "peer", from: agent, handback: true },
    message: { content: `Another Claude session sent a message:\n<agent-message from="${agent}">\n[Subagent hand-back] The report follows:\n  No findings.\n</agent-message>` },
  });
  const lenses = ["correctness", "security", "tests", "callers"];
  write("deep", [
    { type: "agent-name", agentName: "deep" },
    tool("k1", "Skill", { skill: "review", args: "deep all" }, 1.1),
    ok("k1", "Launching skill: review", 1.1),
    ...lenses.map((lens, i) => tool(`d${i}`, "Agent", { subagent_type: "general-purpose", description: `Review the diff for ${lens}` }, 1.2, "fan")),
    ...lenses.map((_, i) => ok(`d${i}`, "No findings.", 1.4)),
    turnEnd(1.5),
  ]);
  write("rounds", [
    { type: "agent-name", agentName: "rounds" },
    reviewer("r1", 1.1),
    launched("r1", "a1111111111111111", 1.1),
    { ...turnEnd(1.2), pendingBackgroundAgentCount: 1 },
    handBack("a1111111111111111", 1.3),
    tool("r2", "SendMessage", { to: "a1111111111111111", message: "Please re-check the fixes." }, 1.4),
    { ...turnEnd(1.5), pendingBackgroundAgentCount: 1 },
    handBack("a1111111111111111", 1.6),
    tool("r3", "SendMessage", { to: "a1111111111111111", message: "One more look." }, 1.7),
    { ...turnEnd(1.8), pendingBackgroundAgentCount: 1 },
    handBack("a1111111111111111", 1.9),
    turnEnd(2),
  ]);
  const twice = reviewer("w1", 1.1);
  write("twice", [
    { type: "agent-name", agentName: "twice" },
    twice,
    launched("w1", "a2222222222222222", 1.1),
    twice,
    { ...turnEnd(1.2), pendingBackgroundAgentCount: 1 },
    handBack("a2222222222222222", 1.3),
    turnEnd(1.4),
  ]);
  return collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY, commits: false });
}

test("one deep review's parallel reviewers are one round, rounds one after another each count, and a reviewer listed twice counts once", () => {
  const reviews = Object.fromEntries(reviewFixture().sessions.map((s) => [s.label, s.reviews]));
  assert.deepEqual(reviews, { deep: 1, rounds: 3, twice: 1 });
  const deep = render(reviewFixture()).find((l) => l.trimStart().startsWith("deep"));
  assert.doesNotMatch(deep, /PAST CAP/);
  const data = reviewFixture(), flags = (more) => render({ ...data, sessions: [{ ...data.sessions[0], reviews: 8, ...more }] }).find((l) => l.includes("8 reviews"));
  assert.doesNotMatch(flags({ rounds: 3 }), /PAST CAP/, "eight over several pieces of work");
  assert.match(flags({ rounds: 4 }), /8 reviews PAST CAP \(4 on one piece of work\)/);
});

// The 12/8 retro's two false flags, with the commands as dotfiles-edits:442
// and :459 and typings-copy:183 ran them.
const EDITS_442 = "f=plugins/tc/skills/grill-me/SKILL.md\nsed -i '43s/planning does not decide that\\./& Save the settled plan and its checklist as a plan file, as the global rule on plan files says, and name its path in the close so a later session can build from it./' $f\nsed -i \"3s/or when a described idea is too thin to build from\\. Ends with the plan restated as settled plus a numbered acceptance checklist, never with code\\./or when a rough idea and a goal have no plan yet. Ends with the plan restated as settled plus a numbered acceptance checklist, saved as a plan file, never with code./\" $f\ngit diff --stat\ngit add $f && git commit -qm \"docs(grill-me): save the settled plan as a plan file\n\nTommy uses grill-me to turn a rough idea and a goal into a plan file, but the skill's close never said to save one, so it depended on the session remembering the global rule.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_014bie9u7F93Ay6JUM9F1Fnr\" && git fetch -q && git rebase -q origin/main && sha=$(git rev-parse HEAD) && echo $sha && ./install.sh 2>&1 | grep -E \"WARN|1024\" ; git push origin $sha:main 2>&1|tail -1";
const EDITS_459 = "f=plugins/tc/skills/grill-me/SKILL.md\nsed -i \"3s/or when a rough idea and a goal have no plan yet\\./when a described idea is too thin to build from, or when a rough idea and a goal have no plan yet./\" $f\ngit add $f && git commit -qm \"docs(grill-me): keep the thin-idea trigger in the description\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_014bie9u7F93Ay6JUM9F1Fnr\" && git fetch -q && git rebase -q origin/main && sha=$(git rev-parse HEAD) && echo $sha && ./install.sh 2>&1 | grep -E \"WARN|1024\"; git push origin $sha:main 2>&1|tail -1\nfor s in edc11810f59fc1e0722a5eb5425a5c06c07d48c3 $sha; do :; done; echo $sha > \"C:/Users/Tommy/AppData/Local/Temp/claude/s/731439707916/scratchpad/sha\"";
const TYPINGS_183 = "H=\"C:/Users/Tommy/AppData/Local/Temp/claude/s/027386808780/scratchpad/home\"; rm -rf \"$H\"; mkdir -p \"$H/AppData/Roaming\" \"$H/.config/herdr-app/layouts\"; cp ~/.config/herdr-app/layouts/main.json \"$H/.config/herdr-app/layouts/\" 2>/dev/null\nfor i in 1 2; do HOME=\"$H\" APPDATA=\"$H/AppData/Roaming\" HERDR_APP_HOME=\"$H/.config/herdr-app\" ./install.sh > \"$H/../run$i.txt\" 2>&1; echo \"run $i exit $?\"; done\ncd \"$H/..\"; grep -c \"COPY.*mods/\" run1.txt; echo \"--- run 2 mod/herdr lines:\"; grep -E \"herdr-app|mods/\" run2.txt | grep -v \"  OK  \" ; echo \"COPY in run2: $(grep -c 'COPY' run2.txt)\"; grep -E \"WARN\" run2.txt | head";

test("counts a push whose source resolves to a sha as by sha", () => {
  assert.equal(pushesBySha(EDITS_442), true);
  assert.equal(pushesBySha(EDITS_459), true);
  assert.equal(pushesBySha("git push origin 3da4a4f:main"), true);
  assert.equal(pushesBySha("git push origin 3da4a4f0e1b2c3d4e5f60718293a4b5c6d7e8f90:main"), true);
  assert.equal(pushesBySha('sha="$(git rev-parse HEAD)" && git push origin "$sha":main'), true);
  assert.equal(pushesBySha("sha=$(git rev-parse --short HEAD); git push origin ${sha}:main"), true);
  assert.equal(pushesBySha("export SHA=3da4a4f; git push origin $SHA:refs/heads/main"), true);
  assert.equal(pushesBySha("git push origin $(git rev-parse HEAD):main"), true);
  assert.equal(pushesBySha("git -C ../dotfiles push origin $(git -C . rev-parse HEAD):main"), true);
  // A branch deletion or a stash push beside it publishes nothing.
  assert.equal(pushesBySha("git push origin 3da4a4f:main && git push origin --delete tommyxchow/old"), true);
  assert.equal(pushesBySha("git stash push -m wip; git push origin 3da4a4f:main"), true);
  assert.equal(pushesBySha("git push --dry-run origin 3da4a4f:main 2>/dev/null"), true);
  assert.equal(pushesBySha("git push origin 3da4a4f:main :tommyxchow/old"), true);
  assert.equal(pushesBySha("git push origin 3da4a4f:main && push-watch main"), true);
  // push-watch sends the one commit it read, so it is the usual push, not a break.
  assert.equal(pushesBySha("push-watch main"), true);
  assert.equal(pushesBySha("push-watch main && git push origin 3da4a4f:main"), true);
});

test("still flags a push by branch name, however it is spelled", () => {
  assert.equal(pushesBySha("git push origin main"), false);
  assert.equal(pushesBySha("git push origin HEAD:main"), false);
  assert.equal(pushesBySha("push-watch main && git push origin main"), false);
  assert.equal(pushesBySha("git push origin main && push-watch main"), false);
  assert.equal(pushesBySha("git push -u origin tommyxchow/feat"), false);
  assert.equal(pushesBySha("b=$(git rev-parse --abbrev-ref HEAD); git push origin $b:main"), false);
  assert.equal(pushesBySha("b=$(git branch --show-current); git push origin $b:main"), false);
  // A variable never assigned in the command could hold anything.
  assert.equal(pushesBySha("git push origin $sha:main"), false);
  // A sha read for something else doesn't make a later branch push one.
  assert.equal(pushesBySha("sha=$(git rev-parse HEAD); echo $sha; git push origin main"), false);
  // One push by sha doesn't excuse a branch push beside it.
  assert.equal(pushesBySha("git push origin $(git rev-parse HEAD):main; git push origin main"), false);
  assert.equal(pushesBySha("git push origin 3da4a4f:main; git push origin main"), false);
  assert.equal(pushesBySha("git push origin 3da4a4f:main feat"), false);
  assert.equal(pushesBySha("git push origin $(git rev-parse HEAD):main main"), false);
});

test("skips a fake home set through a variable, but not a real home", () => {
  assert.equal(setsFakeMachine(TYPINGS_183), true);
  assert.equal(setsFakeMachine("S=C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad; HOME=$S/fakehome bash ./install.sh"), true);
  assert.equal(setsFakeMachine("H=/tmp/x/home; HOME=${H} ./install.sh"), true);
  assert.equal(setsFakeMachine('H="$(mktemp -d)"; HOME="$H" ./install.sh'), true);
  assert.equal(setsFakeMachine('$env:HOME = "C:/Users/Tommy/AppData/Local/Temp/claude/s/1/scratchpad/home"; bash ./install.sh'), true);
  // PowerShell reads env names in any case, and spells PATH as Path.
  assert.equal(setsFakeMachine('$Env:Path = "C:/tmp/fake/bin"; bash ./install.sh'), true);
  assert.equal(setsFakeMachine('$env:home = "C:/tmp/fake"; bash ./install.sh'), true);
  assert.equal(setsFakeMachine("./install.sh"), false);
  assert.equal(setsFakeMachine('H=C:/Users/Tommy; HOME="$H" ./install.sh'), false);
  assert.equal(setsFakeMachine('PATH="/c/Program Files/nodejs:$PATH" ./install.sh 2>&1 | tee "C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad/install.log"'), false);
  // A fake folder assigned after the run doesn't change the home it ran in.
  assert.equal(setsFakeMachine('HOME="$H" ./install.sh; H=/tmp/fake'), false);
});

// A throwaway repo that replays real dotfiles commits from 12/5 to 12/8 by
// subject and committer time: 0a8648c added the bare g hook at 6:23pm on 12/8
// and f3ee8c7 reverted it twenty minutes later.
function gitRepo() {
  const dir = tempFolder("retro-git-");
  const git = (args, date) => {
    const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" };
    const run = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8", env });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.trim();
  };
  const commit = (date, subject, files, body = "") => {
    for (const [name, text] of Object.entries(files)) {
      const file = join(dir, name);
      if (text === null) rmSync(file);
      else {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      }
    }
    git(["add", "-A"], date);
    git(["commit", "-qm", body ? `${subject}\n\n${body}` : subject], date);
    return git(["rev-parse", "--short", "HEAD"], date);
  };
  git(["init", "-q", "-b", "main"], "2026-12-05T10:00:00-08:00");
  return { dir, commit };
}

function historyFixture() {
  const { dir, commit } = gitRepo();
  const shas = {};
  shas.old = commit("2026-12-05T10:00:00-08:00", "feat(hq): count review rounds in the digest", { "watch.mjs": "a\nb\nc\n", "CLAUDE.md": "one\ntwo\n" });
  shas.hook = commit("2026-12-08T18:23:32-08:00", "feat(hooks): explain a bare g or go reply with a UserPromptSubmit hook", { "go-reply.sh": "echo g\necho go\n", "CLAUDE.md": "one\ntwo\ngo hook\n" });
  // Fixes lines the week-old commit wrote, so it fixes nothing recent.
  shas.round = commit("2026-12-08T18:35:47-08:00", "fix(hq): count a review round only once the last reviewer finished", { "watch.mjs": "a\nB\nc\n" });
  // Adds lines and removes none, so there is nothing to trace back.
  shas.typings = commit("2026-12-08T18:40:00-08:00", "fix(install): stop copying herdr's generated typings into the mods", { "install.sh": "skip typings\n" });
  shas.revert = commit("2026-12-08T18:43:22-08:00", "revert(hooks): remove the bare g or go UserPromptSubmit hook", { "go-reply.sh": null, "CLAUDE.md": "one\ntwo\n" }, "Reverts 0a8648c.");
  // A feature rewriting a recent line is new work, not a fix.
  shas.feat = commit("2026-12-08T19:00:00-08:00", "feat(install): say which typings it skipped", { "install.sh": "skip typings, and say so\n" });
  // A path with a space, and a removed line that reads like a diff header.
  shas.notes = commit("2026-12-08T19:10:00-08:00", "feat(docs): add a note", { "my notes.md": "keep\nadded\n" });
  shas.probe = commit("2026-12-08T19:12:00-08:00", "feat(lua): add a probe", { "probe.lua": "-- header\na\nb\nlocal x = 1\n" });
  shas.note = commit("2026-12-08T19:20:00-08:00", "fix(docs): drop the stray note", { "my notes.md": "keep\n" });
  // The removed `-- header` reads as `--- header` in the diff, before a second hunk.
  shas.lua = commit("2026-12-08T19:25:00-08:00", "fix(lua): drop the header and set x", { "probe.lua": "a\nb\nlocal x = 2\n" });
  return { dir, shas };
}

const DEC_8 = { since: Date.parse("2026-12-08T08:00:00Z"), until: Date.parse("2026-12-09T08:00:00Z") };

test("counts a fix or revert of lines another commit wrote in the 48 hours before", () => {
  const { dir, shas } = historyFixture();
  const found = recentFixes(dir, DEC_8);
  assert.equal(found.fixes, 5);
  assert.deepEqual(found.rows.map((r) => [r.sha, r.earlier.map((e) => e.sha)]), [[shas.revert, [shas.hook]], [shas.note, [shas.notes]], [shas.lua, [shas.probe]]]);
  assert.equal(found.rows[0].earlier[0].minutes, 20);
  assert.match(found.rows[0].subject, /^revert\(hooks\)/);
});

test("counts a fix of a repo's first commit when that commit is inside the 48 hours", () => {
  const { dir, commit } = gitRepo();
  const start = commit("2026-12-08T10:00:00-08:00", "feat: start", { "a.txt": "one\ntwo\n" });
  const fix = commit("2026-12-08T11:00:00-08:00", "fix: correct it", { "a.txt": "one\n2\n" });
  assert.deepEqual(recentFixes(dir, DEC_8).rows.map((r) => [r.sha, r.earlier.map((e) => e.sha)]), [[fix, [start]]]);
});

test("leaves out a fix whose earlier commit was a day before the window's 48 hours", () => {
  const { dir } = historyFixture();
  const found = recentFixes(dir, { since: Date.parse("2026-12-07T08:00:00Z"), until: Date.parse("2026-12-08T08:00:00Z") });
  assert.deepEqual(found, { fixes: 0, rows: [] });
});

test("renders the count with the route it can't tell apart, and each fix with what it fixed", () => {
  const { dir } = historyFixture();
  const empty = collect({ projectsDir: join(dir, "none"), closeDirs: [], window: DEC_8, commits: false });
  const lines = render({ ...empty, recentFixes: [{ repo: "dotfiles", ...recentFixes(dir, DEC_8) }] });
  const at = lines.findIndex((l) => l.startsWith("Fixes of a change"));
  assert.match(lines[at + 1], /^ {2}dotfiles: 3 of 5 fix or revert commits changed lines another commit wrote in the 48 hours before/);
  assert.match(lines[at + 1], /full review or one pass isn't told apart/);
  assert.match(lines[at + 2], /revert\(hooks\): remove the bare g .* <- [0-9a-f]+ feat\(hooks\): explain a bare g .*, 20m before/);
});
