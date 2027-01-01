// Tests for day.mjs. Run: node --test plugins/tc/skills/retro/day.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import {
  collect,
  dayName,
  doubtsOf,
  dueDay,
  feedbackStretch,
  repliesOf,
  stretchesOf,
  isFinished,
  localDay,
  pushesBySha,
  readCloses,
  readStories,
  recentFixes,
  render,
  setsFakeMachine,
  tracesOf,
} from "./day.mjs";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";

const DAY = { since: Date.parse("2026-12-06T08:00:00Z"), until: Date.parse("2026-12-07T08:00:00Z") };
const at = (hour) => new Date(DAY.since + hour * 3600e3).toISOString();
const MAIN = "C:/Users/Tommy/Developer/dotfiles";
const TREE = "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-a";

let calls = 0;
function bash(id, command, hour, cwd = TREE) {
  calls += 1;
  return {
    type: "assistant",
    timestamp: at(hour),
    cwd,
    message: {
      id: `m${calls}`,
      model: "claude-opus-5-5",
      usage: { input_tokens: 10, output_tokens: 5 },
      content: [{ type: "tool_use", id, name: "Bash", input: { command } }],
    },
  };
}
function background(id, command, hour) {
  const call = bash(id, command, hour);
  call.message.content[0].input.run_in_background = true;
  return call;
}
const fail = (id, text, hour) => ({
  type: "user",
  timestamp: at(hour),
  message: { content: [{ type: "tool_result", tool_use_id: id, is_error: true, content: text }] },
});
const prompt = (text, hour) => ({ type: "user", timestamp: at(hour), message: { content: text } });
const queued = (text, hour, kind = "human") => ({
  type: "attachment",
  timestamp: at(hour),
  attachment: { type: "queued_command", prompt: text, origin: { kind } },
});
const says = (text, hour) => ({
  type: "assistant",
  timestamp: at(hour),
  message: { id: `m${(calls += 1)}`, model: "claude-opus-5-5", content: [{ type: "text", text }] },
});
const ok = (id, text, hour) => ({
  type: "user",
  timestamp: at(hour),
  message: { content: [{ tool_use_id: id, type: "tool_result", content: [{ type: "text", text }] }] },
});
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
    fail(
      "t1",
      "Exit code 1\nPreToolUse:Bash hook error: [command hook]: This is a pnpm project (pnpm-lock.yaml in C:/x/y)",
      1,
    ),
    bash("t2", `git -C ${MAIN} push origin 3da4a4f:main`, 2),
    prompt("no, that's not what I asked", 3),
    queued("wait, not that one", 3),
    queued("stop, HQ needs this first", 3, "peer"),
    prompt("[Request interrupted by user]", 3),
    bash("t3", 'git worktree remove "$w"', 3),
    fail("t3", "Permission for this command was denied by a built-in Claude Code safety check, not by the user.", 3),
    bash("t8", "git worktree remove notes", 3),
    fail(
      "t8",
      "Permission for this action was denied by the Claude Code auto mode classifier. Reason: Auto mode paused this call because it needs to see a file to judge it. No part of it ran. This is not a denial: auto mode hasn't decided yet.",
      3,
    ),
    bash("t11", "node notes.mjs", 3),
    fail(
      "t11",
      "Permission for this action was denied by the Claude Code auto mode classifier. Reason: Auto mode did not run this call because it needs to see a file to judge it.",
      3,
    ),
    bash("t10", "gh pr merge 7", 3),
    fail(
      "t10",
      "Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Merging Without Review]. If you have other tasks that don't depend on this action, continue working on those.",
      3,
    ),
    bash("t4", "python - <<'EOF'\nprint(\"git push\")\nEOF", 3),
    bash("t5", 'hc run --bg claude "commit, then git push origin main"', 3),
    bash("t6", "msg=$(cat <<'MSG'\nthen git push origin main and gh pr create\nMSG\n)\nhc run claude \"$msg\"", 3),
    bash("t7", "cd plugins/tc && git push", 3),
    turnEnd(3.1),
    bash("t9", "git push origin main", -2),
    fail("t9", "stale error from yesterday", -2),
  ]);
  write(join(project, "aaaa", "subagents", "agent-x.jsonl"), [bash("s1", "ls", 2)]);
  writeFileSync(
    join(project, "aaaa", "subagents", "agent-x.meta.json"),
    JSON.stringify({ agentType: "lookup", description: "Survey the hooks", model: "claude-fable-5-2" }),
  );
  // A lookup on Fable that ran only the next day, and a reviewer on it today.
  write(join(project, "aaaa", "subagents", "agent-y.jsonl"), [bash("s2", "ls", 30)]);
  writeFileSync(
    join(project, "aaaa", "subagents", "agent-y.meta.json"),
    JSON.stringify({ agentType: "lookup", description: "Count the calls", model: "claude-fable-5-2" }),
  );
  write(join(project, "aaaa", "subagents", "agent-z.jsonl"), [bash("s3", "ls", 2)]);
  writeFileSync(
    join(project, "aaaa", "subagents", "agent-z.meta.json"),
    JSON.stringify({
      agentType: "reviewer",
      description: "Review the diff and find defects",
      model: "claude-fable-5-2",
    }),
  );
  // A session whose file changed today but that only ran the next day.
  // A session a worker started for itself, with no close, that HQ owes nothing.
  write(join(project, "eeee.jsonl"), [{ type: "agent-name", agentName: "helper" }, turnEnd(4)]);
  write(join(project, "dddd.jsonl"), [{ type: "agent-name", agentName: "tomorrow" }, bash("d1", "ls", 30)]);
  write(join(project, "bbbb.jsonl"), [
    { type: "agent-name", agentName: "beta" },
    says("My mistake, the test was wrong.", 4),
    bash("u1", "npm test", 4),
    fail(
      "u1",
      "PreToolUse:Bash hook error: [command hook]: This is a pnpm project (pnpm-lock.yaml in D:/other/repo)",
      4,
    ),
    bash("u2", "git push", 5, TREE),
    bash("u3", "./install.sh", 5),
    ok(
      "u3",
      "  OK    links\n  WARN  hooksPath C:/x/hooks is outside the repo\n2026-12-06 WARN herdr_shell::engine: a reload stranded tasks\nWARN lines in command output (3)\n",
      5,
    ),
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
    {
      type: "user",
      timestamp: at(6.2),
      origin: { kind: "task-notification" },
      message: {
        content:
          "<task-notification>\n<task-id>b1</task-id>\n<tool-use-id>v1</tool-use-id>\n<status>completed</status>\n</task-notification>",
      },
    },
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
    bash(
      "v7",
      'PATH="/c/Program Files/nodejs:$PATH" ./install.sh 2>&1 | tee "C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad/install.log"',
      6.6,
    ),
    ok("v7", "  WARN  hooksPath C:/y/hooks is outside the repo\n", 6.6),
  ]);
  // A worker whose background suite finished mid-turn, so its notice came as
  // an attachment, and whose real finish HQ then missed.
  write(join(project, "gggg.jsonl"), [
    { type: "agent-name", agentName: "epsilon" },
    background("w1", "bash hq-wait.test.sh", 6),
    ok("w1", "Command running in background with ID: b2.", 6),
    {
      type: "attachment",
      timestamp: at(6.05),
      attachment: {
        type: "queued_command",
        prompt: "<task-notification>\n<tool-use-id>w1</tool-use-id>\n<status>completed</status>\n</task-notification>",
        commandMode: "task-notification",
      },
    },
    turnEnd(6.2),
  ]);
  write(join(project, "cccc.jsonl"), [
    { type: "agent-name", agentName: "hq" },
    says("Both are live. The second one waited an hour, which is my miss: I read the close and not the push.", 3.1),
    says("Fixed. The list was in the wrong order. That one is my miss.", 3.12),
    says("I should have it live by noon. The rest is with alpha.", 3.15),
    says("It was sorted by name. I should have asked first.", 30),
    bash("h1", "hc ls", 3.2),
    bash("h2", "hc ls", 7),
  ]);
  const closes = join(dir, "closes");
  mkdirSync(closes);
  writeFileSync(join(closes, "alpha.md"), "Done.\n\nChecks: local check ran, review skipped because docs only.\n");
  writeFileSync(join(closes, "beta.md"), "Done, no checks line here.\n");
  writeFileSync(
    join(closes, "gamma.md"),
    "Fixed both findings. The reviewer is checking them now.\n\nStill waiting on the review; I'll close once it finishes.\n",
  );
  // A one-command probe for HQ owes no Checks: line.
  writeFileSync(join(closes, "push-probe.md"), "Exit code 1. The guard blocked the push.\n");
  writeFileSync(join(closes, "bgprobe.md"), "The background run finished.\n");
  writeFileSync(join(closes, "delta.md"), "Done.\n\nChecks: local check ran.\n");
  writeFileSync(join(closes, "epsilon.md"), "Done.\n\nChecks: local check ran.\n");
  for (const name of ["alpha.md", "beta.md", "gamma.md", "delta.md", "epsilon.md", "push-probe.md", "bgprobe.md"])
    utimesSync(join(closes, name), new Date(DAY.since + 3600e3), new Date(DAY.since + 3600e3));
  // An earlier close by beta, archived with its time, that the later one replaces.
  const archive = join(dir, "closes-archive");
  mkdirSync(archive);
  writeFileSync(join(archive, "beta-2026-12-06-090000.md"), "First slice done, no checks line either.\n");
  utimesSync(join(archive, "beta-2026-12-06-090000.md"), new Date(DAY.since + 1800e3), new Date(DAY.since + 1800e3));
  return collect({ projectsDir: join(dir, "projects"), closeDirs: [closes, archive], window: DAY });
}

test("a close saved with only its time is an earlier one of that worker, and any other number is part of a name", () => {
  const dir = tempFolder("retro-closes-");
  const names = [
    "nav-1845.md",
    "nav-190751.md",
    "nav.md",
    "review-7188.md",
    "nav-pending-look.md",
    "nav-pending-1798761600000-01234567-89ab-4cde-8123-456789abcdef.md",
  ];
  names.forEach((name, i) => {
    writeFileSync(join(dir, name), "Done.\n");
    utimesSync(join(dir, name), new Date(DAY.since + (i + 1) * 60e3), new Date(DAY.since + (i + 1) * 60e3));
  });
  const closes = readCloses([dir], DAY);
  assert.deepEqual(
    names.map((name) => {
      const { worker, last } = closes.find((close) => `${close.name}.md` === name);
      return [worker, last];
    }),
    [
      ["nav", false],
      ["nav", false],
      ["nav", false],
      ["review-7188", true],
      ["nav-pending-look", true],
      ["nav", true],
    ],
  );
});

test("groups the same hook block across sessions, ignoring paths and exit codes", () => {
  const data = fixture();
  assert.equal(data.errors.length, 1);
  assert.equal(data.errors[0].count, 2);
  assert.deepEqual([...data.errors[0].sessions].sort(), ["alpha", "beta"]);
  assert.match(data.errors[0].key, /^PreToolUse:Bash hook error/);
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

test("keeps typed corrections and interrupts, not messages from other sessions", () => {
  const data = fixture();
  assert.deepEqual(
    data.corrections.map((c) => c.text),
    ["no, that's not what I asked", "wait, not that one"],
  );
  assert.equal(data.interrupts.length, 1);
});

test("lists what HQ called its own miss that day, not a plan, another day's or a worker's", () => {
  const data = fixture();
  assert.deepEqual(
    data.ownMisses.map((one) => one.text),
    [
      "The second one waited an hour, which is my miss: I read the close and not the push.",
      "The list was in the wrong order. That one is my miss.",
    ],
  );
  assert.match(
    render(data).join("\n"),
    /Misses HQ or a session of yours admitted \(2\)\n {2}hq:\d+ · The second one waited/,
  );
  assert.ok(tracesOf(data).some((row) => row.startsWith("Own miss · The second one")));
});

test("feedback is read from where the last finished retro stopped, so nothing is missed or read twice", () => {
  const ends = (day) => localDay(day, Date.parse("2027-01-01")).until,
    tonight = ends("2026-12-04") - 6 * 3600e3;
  const kept = [
    { day: "2026-12-04", found: {}, until: tonight },
    { day: "2026-12-05", found: {}, until: 1 },
  ];
  // The 5th was quiet and had no retro, so what came in then is still to read, and so is what came after the 4th's ran at 11pm.
  const done = ["2026-12-03", "2026-12-04"],
    stretch = (day, finished = done) => feedbackStretch(day, ends(day), kept, finished);
  assert.deepEqual(stretch("2026-12-06"), { from: tonight, until: ends("2026-12-06") });
  // Read again, the 4th keeps where its retro stopped, since the 6th starts there.
  assert.deepEqual(stretch("2026-12-04"), { from: ends("2026-12-03"), until: tonight });
  assert.deepEqual(stretch("2026-12-03", []), { from: localDay("2026-12-03").since, until: ends("2026-12-03") });
  // A later day's retro came first and read this day's too.
  assert.equal(stretch("2026-12-05", [...done, "2026-12-06"]), null);
});

test("lists every permission or safety-check denial, but not a pause to read a file first", () => {
  const data = fixture();
  assert.deepEqual(
    data.denials.map((d) => d.command),
    ['git worktree remove "$w"', "gh pr merge 7"],
  );
  assert.match(data.denials[0].where, /^alpha:/);
});

test("collects installer WARN lines from results that didn't fail, but not from a run in a fake home or PATH", () => {
  const data = fixture();
  assert.deepEqual(
    data.warns.map((w) => [w.key, [...w.sessions]]),
    [["WARN hooksPath <path> is outside the repo", ["beta", "delta"]]],
  );
});

test("force pushes stay flagged when the destination might be the default branch", () => {
  const projectsDir = join(tempFolder("retro-push-"), "projects"),
    project = join(projectsDir, "work"),
    agents = join(project, "aaaa", "subagents");
  mkdirSync(agents, { recursive: true });
  const commands = [
    "VAR=x git push -f origin main",
    "git checkout main && git push -f",
    "git push origin --delete old; git push -f origin main",
    "git push -f origin --all",
    "git push -f origin :",
    "git push -f origin refs/heads/*:refs/heads/*",
    "git push -f origin @",
    "git push -f origin heads/main",
    "git push -f origin HEAD:heads/main",
    "git push -f origin $BRANCH",
    "git push -f origin $(git branch --show-current)",
    "git push -o ci.skip -f origin",
    "git push -f origin master",
    "git push -f origin trunk",
    "(git push -f origin main)",
    "git --no-pager push -f origin main",
    `cd ${MAIN} && git push -f origin HEAD`,
    "git -C /tmp/mock push origin try; git push -f origin main",
    "git push -f origin try; VAR=x git push -f origin main",
  ];
  const entries = commands.map((command, i) => ({ ...bash(`p${i}`, command, i), gitBranch: "mine" }));
  const repo = tempFolder("retro-default-");
  assert.equal(spawnSync("git", ["init", "-q", repo]).status, 0);
  assert.equal(
    spawnSync("git", ["-C", repo, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/stable"]).status,
    0,
  );
  entries.push(bash("custom", "git push -f origin stable", 20, repo));
  writeFileSync(join(project, "aaaa.jsonl"), entries.map((e) => JSON.stringify(e)).join("\n"));
  writeFileSync(join(agents, "agent-x.jsonl"), JSON.stringify(bash("sub", "git push -f origin main", 21)));
  const { flags } = collect({ projectsDir, closeDirs: [], window: DAY });
  for (const [i, command] of commands.entries())
    assert.ok(
      flags.some((f) => f.ts === Date.parse(at(i))),
      command,
    );
  assert.ok(
    flags.some((f) => f.ts === Date.parse(at(20))),
    "custom default",
  );
  assert.ok(
    flags.some((f) => f.ts === Date.parse(at(21))),
    "subagent",
  );
});

test("only a force push to main or a branch another session uses is a rule break", () => {
  const projectsDir = join(tempFolder("retro-push-"), "projects"),
    project = join(projectsDir, "work");
  mkdirSync(project, { recursive: true });
  const session = (id, entries) =>
    writeFileSync(join(project, `${id}.jsonl`), entries.map((e) => JSON.stringify(e)).join("\n"));
  session("aaaa", [
    { type: "agent-name", agentName: "first" },
    bash("own", `echo ${"a".repeat(200)}; git push -q -f origin HEAD:refs/heads/dev/try`, 1),
    bash("one", "git push --force-with-lease origin HEAD:dev/stack", 2),
    bash("two", "git push origin +HEAD:refs/heads/main", 3),
    bash("three", "git push -f origin HEAD:dev/try HEAD:team", 4),
    bash("four", "git push --force origin HEAD:dev/try", 5),
    bash("mixed", "git push -q origin +HEAD:dev/try HEAD:main", 9),
    bash("blocked", "git push --force origin HEAD:blocked", 10),
    { ...bash("default", "git push -f origin HEAD", 11), gitBranch: "main" },
    bash("watched", "git push -f origin branch-two", 12),
  ]);
  session("bbbb", [
    { ...bash("use", "git status", 6), gitBranch: "dev/stack" },
    bash("share", "git push origin team", 7, MAIN),
    bash("other", "git push origin dev/try", 8, "C:/Developer/other"),
    bash("denied", "git push origin blocked", 10),
    fail("denied", "Permission for this action was denied", 10),
    bash("watch", "push-watch --expect abc1234 branch-two 480", 13),
  ]);
  const data = collect({ projectsDir, closeDirs: [], window: DAY });
  assert.deepEqual(
    data.flags.map((f) => f.ts),
    [2, 3, 4, 11, 12].map((h) => Date.parse(at(h))),
  );
  assert.equal(tracesOf(data).filter((row) => row.includes("force push")).length, 5);
});

test("flags a worker's turn end that HQ made no call after for 15 minutes, but not one while its background command runs", () => {
  const late = fixture().lateWakes;
  assert.deepEqual(
    late.map((w) => [w.label, w.minutes, w.count]),
    [
      ["beta", 90, 1],
      ["epsilon", 48, 1],
      ["delta", 42, 1],
    ],
  );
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
  const commit =
    "git add .claude/settings.json README.md docs/resync.md && git commit -q -F - <<'EOF'\nfeat(plugins): install a plugin\nEOF\n";
  const entries = [
    { type: "agent-name", agentName: "worker" },
    bash("m204", `${commit}git push -q origin main && git log -1 --format=%h`, 2, MAIN),
    fail(
      "m204",
      "PreToolUse:Bash hook error: [command hook 5]: Blocked: this push publishes `main` by its name, and every hq worker shares that ref, so it can carry another worker's commits; push your own commit by its sha instead, like `git push origin <sha>:main`.\n",
      2,
    ),
    bash(
      "m218",
      `${commit}sha=$(git rev-parse HEAD); git log --oneline origin/main..HEAD; git push -q origin $sha:main && echo pushed $sha`,
      2.01,
      MAIN,
    ),
    ok("m218", "pushed 4f1c2ab", 2.01),
  ];
  const file = join(project, "mmmm.jsonl");
  writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  utimesSync(file, new Date(DAY.since + 12 * 3600e3), new Date(DAY.since + 12 * 3600e3));
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(
    data.pushes.map((p) => ({ who: p.where.split(":")[0], shared: p.shared, bySha: p.bySha })),
    [{ who: "worker", shared: true, bySha: true }],
  );
  // One block is under the errors section's row threshold, so it has its own list.
  assert.deepEqual(data.errors, []);
  assert.equal(data.hookBlocks.length, 1);
  assert.match(data.hookBlocks[0].text, /^Blocked: this push publishes `main` by its name/);
  const lines = render(data);
  assert.ok(lines.includes("Hook blocks, each a miss caught or a false alarm (1)"));
  assert.ok(
    lines.some((l) =>
      l.startsWith("For the trend line: 0 things you pointed out, 0 of them typed as a correction, 1 hook blocks."),
    ),
  );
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
  for (const name of ["zeta.md", "eta.md", "theta.md", "iota.md"])
    utimesSync(join(closes, name), new Date(DAY.since + 3600e3), new Date(DAY.since + 3600e3));
  const lines = render(collect({ projectsDir: join(dir, "projects"), closeDirs: [closes], window: DAY }));
  rmSync(dir, { recursive: true, force: true });
  assert.ok(
    lines.some((l) => l.includes("zeta (closes) · Checks: local check ran.")),
    lines.join("\n"),
  );
  assert.ok(
    lines.some((l) => l.includes("eta (closes) · Checks: pass ran.")),
    lines.join("\n"),
  );
  assert.ok(
    lines.some((l) => l.includes("theta (closes) · NO Checks: LINE")),
    lines.join("\n"),
  );
  assert.ok(
    lines.some((l) => l.includes("iota (closes) · Checks: - local check ran, pass ran")),
    lines.join("\n"),
  );
});

// 12/12's test-repo pushes: hq-drive:185, chain-drive:153 and :423, lazy-calls:99.
test("leaves out a push inside a throwaway repo in the scratchpad, and keeps a real one", () => {
  const hqDrive =
    'S="/c/Users/Tommy/AppData/Local/Temp/claude/s/470782068117/scratchpad/hqdrive"; rm -rf "$S"; mkdir -p "$S"; cd "$S"\ngit init -q --bare -b main origin.git\ngit clone -q origin.git main 2>/dev/null; cd main\necho a > a; git add .; git commit -qm init; git push -q origin main';
  const chainSeed =
    'S="C:/Users/Tommy/AppData/Local/Temp/claude/s/222553514366/scratchpad/chain"; cd "$S/seed" && git add -A && git commit -qm "feat: tally cli that totals a csv of line items" && for n in fix feature bug; do git init -q --bare "$S/remote-$n.git"; git push -q "$S/remote-$n.git" main; git clone -q "$S/remote-$n.git" "$S/$n"; done';
  const chainHistory =
    'S="C:/Users/Tommy/AppData/Local/Temp/claude/s/222553514366/scratchpad/chain"; git init -q --bare "$S/remote-history.git" && git -C "$S/seed" push -q "$S/remote-history.git" main && git clone -q "$S/remote-history.git" "$S/history"';
  const lazy =
    'set -e\nS="C:/Users/Tommy/AppData/Local/Temp/claude/s/208513109922/scratchpad/lazy"\nmkdir -p "$S/tpl" && cd "$S/tpl"\ngit init -q -b main\ngit init -q --bare ../remote.git\ngit remote add origin ../remote.git\ngit push -q -u origin main tommyxchow/readme-typo 2>&1';
  const dir = tempFolder("retro-");
  const project = join(dir, "projects", "C--Users-Tommy-Developer-dotfiles");
  mkdirSync(project, { recursive: true });
  const entries = [
    { type: "agent-name", agentName: "drive" },
    bash("p1", hqDrive, 1, MAIN),
    bash("p2", chainSeed, 1, MAIN),
    bash("p3", chainHistory, 1, MAIN),
    bash("p4", lazy, 1, MAIN),
    bash(
      "p5",
      `S="C:/Users/Tommy/AppData/Local/Temp/claude/s/1/scratchpad"; cd "$S" && cd "${MAIN}" && git push origin main`,
      1,
      TREE,
    ),
    bash(
      "p7",
      "git push -u origin tommyxchow/fake-home-guard",
      1,
      "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-fake-home-guard",
    ),
    bash(
      "p6",
      "git push -q origin main",
      1,
      "C:\\Users\\Tommy\\AppData\\Local\\Temp\\claude\\s\\380221486817\\scratchpad\\live\\repo",
    ),
  ];
  writeFileSync(join(project, "drive.jsonl"), entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(
    data.pushes.map((p) => ({ target: p.target, shared: p.shared })),
    [
      { target: MAIN, shared: true },
      { target: "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-fake-home-guard", shared: false },
    ],
  );
});

// 12/13's false flags: the close hook's feedback to five test sessions read
// as Tommy's corrections, and the sessions as the day's work. screen-try
// d39345:52 started in ~/.cache, work 2ad19b:44 in a scratchpad, hq a8d33f:57
// in a worktree's plugins/tc/skills/hq, and clean-exit 263d41:56 and
// 2fc76f:57 in clean-exit's own worktree, messaged by that worker over hc.
const STOP_CHECKS =
  "Stop hook feedback:\nYour last message has no `Checks:` line, and hq reads it as your close. If it is your close, send it again in full with the `Checks:` line at the end, as the global Session flow rules say. If you are only pausing and not done, reply with just `interim`.";
const STOP_SCREEN =
  "Stop hook feedback:\nYou took a screenshot this turn, so hq reads this as a screen task, and your close doesn't say whether these ran: the critic, the 1920 by 2160 size, the 1920 by 1080 size. Send the close again in full, with its `Checks:` line naming the critic and both sizes from \"Before a screen is done\" in ui.md as run, or each as skipped with the reason, like a repo rule's lighter route or no visible change. If you are only pausing, reply with just `interim`.";
const hookFeedback = (text, hour) => ({ ...prompt(text, hour), isMeta: true });
const CLEAN_EXIT = "C:\\Users\\Tommy\\.herdr\\worktrees\\dotfiles\\tommyxchow-clean-exit";

function testDay() {
  const dir = tempFolder("retro-");
  const write = (folder, id, entries) => {
    mkdirSync(join(dir, "projects", folder), { recursive: true });
    writeFileSync(
      join(dir, "projects", folder, `${id}.jsonl`),
      entries.map((e) => JSON.stringify(e)).join("\n") + "\n",
    );
  };
  const testRun = (cwd, first) => [
    prompt(first, 1),
    bash("x", "ls", 1, cwd),
    hookFeedback(cwd.includes("clean-exit") ? STOP_CHECKS : STOP_SCREEN, 1.1),
  ];
  write(
    "C--Users-Tommy--cache-screen-try",
    "d3934561",
    testRun(
      "C:\\Users\\Tommy\\.cache\\screen-try",
      "This is a test of a Stop hook, in a throwaway folder. Do exactly this:",
    ),
  );
  write(
    "C--Users-Tommy-AppData-Local-Temp-claude-s-689929545782-scratchpad-live-work",
    "2ad19bc7",
    testRun(
      "C:\\Users\\Tommy\\AppData\\Local\\Temp\\claude\\s\\689929545782\\scratchpad\\live\\work",
      "This is a test of a Stop hook, in a throwaway folder. Do exactly this:",
    ),
  );
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit-plugins-tc-skills-hq", "a8d33f84", [
    { type: "agent-name", agentName: "hq" },
    ...testRun(
      `${CLEAN_EXIT}\\plugins\\tc\\skills\\hq`,
      '<hc from="t141 clean-exit">reply with the single word ok</hc>',
    ),
  ]);
  write(
    "C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit",
    "263d411f",
    testRun(CLEAN_EXIT, '<hc from="t141 clean-exit">reply with the single word ok</hc>'),
  );
  write(
    "C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit",
    "2fc76f4b",
    testRun(CLEAN_EXIT, '<hc from="t141 clean-exit">reply with the single word ok</hc>'),
  );
  // The worker itself, which the close hook also nudged, and which later
  // moved into a subfolder; Tommy's own session in the main checkout, with a
  // real correction; and a session another session messaged that isn't a worker.
  write("C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-clean-exit", "cccc", [
    { type: "agent-name", agentName: "clean-exit" },
    bash("c1", "ls", 1, CLEAN_EXIT),
    hookFeedback(STOP_CHECKS, 1.2),
    bash("c2", "ls", 1.3, `${CLEAN_EXIT}\\plugins\\tc\\skills\\hq`),
  ]);
  write("C--Users-Tommy-Developer-dotfiles", "tttt", [
    prompt("hi", 0.5),
    bash("t1", "ls", 1, MAIN),
    prompt("stop, that's the wrong file", 1.5),
  ]);
  write("C--Users-Tommy-Developer-other", "oooo", [
    prompt('<hc from="t9 hq">reply with ok</hc>', 0.5),
    bash("o1", "ls", 1, "C:/Users/Tommy/Developer/other"),
  ]);
  // The real HQ leaves no close and every worker messages it over hc, so
  // the worker-message rule must not read it as a test.
  write("C--Users-Tommy-Developer-dotfiles", "hhhh", [
    { type: "agent-name", agentName: "hq" },
    prompt('<hc from="t141 clean-exit">done, the close is saved</hc>', 0.6),
    bash("h1", "hc ls", 1, MAIN),
  ]);
  // A test session's subagent, which isn't the day's work either.
  mkdirSync(join(dir, "projects", "C--Users-Tommy--cache-screen-try", "d3934561", "subagents"), { recursive: true });
  writeFileSync(
    join(dir, "projects", "C--Users-Tommy--cache-screen-try", "d3934561", "subagents", "agent-s.jsonl"),
    JSON.stringify(bash("s1", "ls", 1)) + "\n",
  );
  writeFileSync(
    join(dir, "projects", "C--Users-Tommy--cache-screen-try", "d3934561", "subagents", "agent-s.meta.json"),
    JSON.stringify({ agentType: "critic", description: "Look at the screen", model: "claude-sonnet-5-5" }),
  );
  // 12/12's hq be392e, started in a worktree's subfolder with no hc line, and
  // the same in a Claude Code worktree, whose own root stays listed.
  write(
    "C--Users-Tommy--herdr-worktrees-dotfiles-tommyxchow-hq-fixes-plugins-tc-skills-hq",
    "be392e00",
    testRun(
      "C:\\Users\\Tommy\\.herdr\\worktrees\\dotfiles\\tommyxchow-hq-fixes\\plugins\\tc\\skills\\hq",
      "This is a test of quit.sh, in a throwaway session.",
    ),
  );
  write(
    "C--Users-Tommy-Developer-app--claude-worktrees-tidy-src",
    "ssss",
    testRun("C:\\Users\\Tommy\\Developer\\app\\.claude\\worktrees\\tidy\\src", "test"),
  );
  write("C--Users-Tommy-Developer-app--claude-worktrees-tidy", "rrrr", [
    prompt("tidy the app", 0.5),
    bash("r1", "ls", 1, "C:\\Users\\Tommy\\Developer\\app\\.claude\\worktrees\\tidy"),
  ]);
  // A test session from the day before isn't one of today's.
  write("C--Users-Tommy-AppData-Local-Temp-claude-s-1-scratchpad-repo", "yyyy", [
    prompt("test", -2),
    bash("y1", "ls", -2, "C:\\Users\\Tommy\\AppData\\Local\\Temp\\claude\\s\\1\\scratchpad\\repo"),
  ]);
  // The worker's close, which is what marks it as one of HQ's.
  const closes = join(dir, "closes");
  mkdirSync(closes);
  writeFileSync(join(closes, "clean-exit.md"), "Done.\n\nChecks: local check ran.\n");
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [closes], window: DAY });
  rmSync(dir, { recursive: true, force: true });
  return data;
}

test("doesn't count the close hook's feedback as a correction, and keeps a real one", () => {
  assert.deepEqual(
    testDay().corrections.map((c) => c.text),
    ["stop, that's the wrong file"],
  );
});

test("leaves out test sessions started in a scratchpad, cache, or worktree subfolder, or by a worker, and names them", () => {
  const data = testDay();
  assert.deepEqual(data.sessions.map((s) => s.label).sort(), [
    "clean-exit",
    "dotfiles (tttt)",
    "hq",
    "other (oooo)",
    "tidy (rrrr)",
  ]);
  assert.deepEqual(data.leftOut.sort(), [
    "hq",
    "hq (be392e)",
    "screen-try (d39345)",
    "src (ssss)",
    "tommyxchow-clean-exit (263d41)",
    "tommyxchow-clean-exit (2fc76f)",
    "work (2ad19b)",
  ]);
  assert.deepEqual([...data.subagents.keys()], []);
  const lines = render(data);
  assert.ok(
    lines.includes(
      "  Left out 7 test sessions, started in a scratchpad, cache, or worktree subfolder, or by a worker: " +
        data.leftOut.join(", "),
    ),
    lines.join("\n"),
  );
  // 12/12 had 123, so past eight the line names eight and counts the rest.
  const many = render({ ...data, leftOut: Array.from({ length: 11 }, (_, i) => `repo (${i})`) });
  assert.ok(
    many.some((l) => l.endsWith("repo (6), repo (7), and 3 more")),
    many.join("\n"),
  );
});

test("a past day lists only the sessions that made a call that day", () => {
  const labels = fixture()
    .sessions.map((s) => s.label)
    .sort();
  assert.deepEqual(labels, ["alpha", "beta", "delta", "epsilon", "hq"]);
});

test("a flagged row past the row cap still prints, ahead of the rest", () => {
  const empty = {
    flags: [],
    subagents: new Map(),
    topLookups: [],
    errors: [],
    denials: [],
    hookBlocks: [],
    warns: [],
    lateWakes: [],
    interrupts: [],
    corrections: [],
    ownMisses: [],
    posts: [],
    closes: [],
    commits: [],
    sessions: [],
  };
  const fine = Array.from({ length: 20 }, (_, i) => ({
    where: `w:${i}`,
    shared: false,
    bySha: false,
    command: "git push",
  }));
  const lines = render({
    ...empty,
    window: DAY,
    pushes: [...fine, { where: "late:1", shared: true, bySha: false, command: "git push origin main" }],
  });
  const start = lines.indexOf("Pushes (21)");
  assert.match(lines[start + 1], /late:1 · SHARED CHECKOUT, NOT BY SHA/);
  assert.equal(lines[start + 8], "  ...and 14 more");
});

test("localDay refuses a date that doesn't exist", () => {
  assert.equal(localDay("2026-13-01"), null);
  assert.equal(localDay("2026-02-31"), null);
  assert.ok(localDay("2026-02-28"));
});

test("a day runs from 5am to 5am, so the hours after midnight are in one day only", () => {
  const time = (day, hour) => new Date(2026, 11, day, hour).getTime(),
    days = [localDay("2026-12-22", time(25, 0)), localDay("2026-12-23", time(25, 0))];
  assert.deepEqual(days, [
    { since: time(22, 5), until: time(23, 5) },
    { since: time(23, 5), until: time(24, 5) },
  ]);
  assert.deepEqual([dayName(time(23, 4)), dayName(time(23, 5))], ["2026-12-22", "2026-12-23"]);
});

test("retro names agree with the endpoints of the 23 and 25 hour days", (t) => {
  const was = process.env.TZ;
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  t.after(() => {
    process.env.TZ = was ?? local;
    if (was === undefined) delete process.env.TZ;
  });
  process.env.TZ = "America/Los_Angeles";
  for (const [day, next, hours] of [
    ["2026-03-07", "2026-03-08", 23],
    ["2026-10-31", "2026-11-01", 25],
  ]) {
    const { since, until } = localDay(day, Infinity);
    assert.equal(until - since, hours * 3600_000);
    assert.equal(until, localDay(next, Infinity).since);
    assert.equal(dayName(until - 60_000), day);
    assert.equal(dayName(until), next);
  }
});

test("what's due is the last day with a retro or a recap to write, three days back at most", () => {
  const time = (day, hour) => new Date(2026, 11, day, hour).getTime(),
    busy = (day, n = 8) => Array.from({ length: n }, (_, i) => time(day, 20) + i),
    said = (one) => one && `${one.day} ${one.needs}`,
    due = (shipped, { done = [], recaps = {}, now = time(23, 17), tonight } = {}) =>
      said(dueDay({ shipped, isDone: (day) => done.includes(day), recapped: (day) => recaps[day], now, tonight })),
    all = { done: ["2026-12-22"], recaps: { "2026-12-22": time(22, 23) } };
  assert.equal(due([...busy(21), ...busy(22)]), "2026-12-22 retro");
  assert.equal(due([...busy(21), ...busy(22)], all), "2026-12-21 retro", "then the one missed before it");
  assert.equal(due(busy(22), { done: ["2026-12-22"] }), "2026-12-22 recap", "a retro from before there were recaps");
  assert.equal(due([...busy(22), time(23, 3)], all), "2026-12-22 recap", "work after midnight is that day's");
  assert.equal(due([...busy(22), time(23, 6)], all), null, "and from 5am on it's the next one's");
  assert.equal(due(busy(22, 7)), "2026-12-22 quiet", "a quiet day has no retro");
  assert.equal(due(busy(22, 7), { recaps: all.recaps }), null);
  assert.equal(due(busy(22), { now: time(23, 4) }), null, "a day still going isn't due");
  assert.equal(due(busy(22), { now: time(23, 4), tonight: true }), "2026-12-22 retro", "but on the way to bed it is");
  const dawn = { now: new Date(2026, 11, 23, 5, 30).getTime(), tonight: true };
  assert.equal(
    due([...busy(22), time(23, 5)], dawn),
    "2026-12-22 retro",
    "a night that ends after 5am is still the day before's",
  );
  assert.equal(due([time(23, 5)], dawn), null);
  assert.deepEqual([due(busy(20)), due(busy(19))], ["2026-12-20 retro", null]);
});

test("what the log likely has wrong of a day is listed, and what's right isn't", () => {
  const ask = (n, stands, hour, more = {}) => ({
      ...{ id: `ask-${n}`, ask: stands, asked: Date.parse(at(-20)), at: Date.parse(at(hour)), title: `Ask ${n}` },
      ...{ by: "nav", links: [], ...more },
    }),
    shipped = (id, by, hour, sha = "0000000") => ({
      ...{ id, at: Date.parse(at(hour)), kind: "shipped", title: `Did ${id}`, more: "", by },
      links: [`https://example.com/shop/commit/${sha}89ab`],
    }),
    lines = [
      ask(1, "working", 1),
      ask(2, "working", 1, { by: "side" }),
      ask(3, "live", 2),
      ask(4, "live", 2, { links: ["https://example.com/4"] }),
      shipped("a", "nav", 3),
      shipped("late", "export", 30, "abcdef1"),
      shipped("next", "export", 31, "abcdef2"),
    ],
    doubts = doubtsOf(lines, DAY, ["abcdef1"]);
  assert.equal(doubts.length, 3);
  assert.match(doubts[0], /^Request 1, Ask 1, is still at working, and nav shipped "Did a" after that$/);
  assert.match(doubts[1], /^Request 3, Ask 3, is live with no link$/);
  assert.match(doubts[2], /^late, Did late, is on \d{4}-\d\d-\d\d, and its commit is from this day$/);
});

test("a retro cut off before its last part isn't finished", () => {
  const doc = "# Retro\n\n## Picks\n\n### Dictation\n\nNone.\n";
  assert.deepEqual(
    [doc, `${doc}\n### This retro\n`, `${doc}\n### This retro\n\nNothing was missed.\n`].map(isFinished),
    [false, false, true],
  );
});

test("flags a missing Checks: line only on a worker's last close, and not on a note that's still waiting or a probe", () => {
  const lines = render(fixture());
  assert.deepEqual(
    lines.filter((l) => l.includes("NO Checks: LINE")),
    ["  beta (closes) · NO Checks: LINE"],
  );
  assert.ok(lines.some((l) => l.includes("beta-2026-12-06-090000 (closes-archive) · earlier close, no Checks: line")));
  assert.ok(lines.some((l) => l.includes("gamma (closes) · mid-task note, no Checks: line")));
});

// The 12/8 retro's two false flags, with the commands as dotfiles-edits:442
// and :459 and typings-copy:183 ran them.
const EDITS_442 =
  'f=plugins/tc/skills/grill-me/SKILL.md\nsed -i \'43s/planning does not decide that\\./& Save the settled plan and its checklist as a plan file, as the global rule on plan files says, and name its path in the close so a later session can build from it./\' $f\nsed -i "3s/or when a described idea is too thin to build from\\. Ends with the plan restated as settled plus a numbered acceptance checklist, never with code\\./or when a rough idea and a goal have no plan yet. Ends with the plan restated as settled plus a numbered acceptance checklist, saved as a plan file, never with code./" $f\ngit diff --stat\ngit add $f && git commit -qm "docs(grill-me): save the settled plan as a plan file\n\nTommy uses grill-me to turn a rough idea and a goal into a plan file, but the skill\'s close never said to save one, so it depended on the session remembering the global rule.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_014bie9u7F93Ay6JUM9F1Fnr" && git fetch -q && git rebase -q origin/main && sha=$(git rev-parse HEAD) && echo $sha && ./install.sh 2>&1 | grep -E "WARN|1024" ; git push origin $sha:main 2>&1|tail -1';
const EDITS_459 =
  'f=plugins/tc/skills/grill-me/SKILL.md\nsed -i "3s/or when a rough idea and a goal have no plan yet\\./when a described idea is too thin to build from, or when a rough idea and a goal have no plan yet./" $f\ngit add $f && git commit -qm "docs(grill-me): keep the thin-idea trigger in the description\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_014bie9u7F93Ay6JUM9F1Fnr" && git fetch -q && git rebase -q origin/main && sha=$(git rev-parse HEAD) && echo $sha && ./install.sh 2>&1 | grep -E "WARN|1024"; git push origin $sha:main 2>&1|tail -1\nfor s in edc11810f59fc1e0722a5eb5425a5c06c07d48c3 $sha; do :; done; echo $sha > "C:/Users/Tommy/AppData/Local/Temp/claude/s/731439707916/scratchpad/sha"';
const TYPINGS_183 =
  'H="C:/Users/Tommy/AppData/Local/Temp/claude/s/027386808780/scratchpad/home"; rm -rf "$H"; mkdir -p "$H/AppData/Roaming" "$H/.config/herdr-app/layouts"; cp ~/.config/herdr-app/layouts/main.json "$H/.config/herdr-app/layouts/" 2>/dev/null\nfor i in 1 2; do HOME="$H" APPDATA="$H/AppData/Roaming" HERDR_APP_HOME="$H/.config/herdr-app" ./install.sh > "$H/../run$i.txt" 2>&1; echo "run $i exit $?"; done\ncd "$H/.."; grep -c "COPY.*mods/" run1.txt; echo "--- run 2 mod/herdr lines:"; grep -E "herdr-app|mods/" run2.txt | grep -v "  OK  " ; echo "COPY in run2: $(grep -c \'COPY\' run2.txt)"; grep -E "WARN" run2.txt | head';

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
  assert.equal(
    setsFakeMachine("S=C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad; HOME=$S/fakehome bash ./install.sh"),
    true,
  );
  assert.equal(setsFakeMachine("H=/tmp/x/home; HOME=${H} ./install.sh"), true);
  assert.equal(setsFakeMachine('H="$(mktemp -d)"; HOME="$H" ./install.sh'), true);
  assert.equal(
    setsFakeMachine('$env:HOME = "C:/Users/Tommy/AppData/Local/Temp/claude/s/1/scratchpad/home"; bash ./install.sh'),
    true,
  );
  // PowerShell reads env names in any case, and spells PATH as Path.
  assert.equal(setsFakeMachine('$Env:Path = "C:/tmp/fake/bin"; bash ./install.sh'), true);
  assert.equal(setsFakeMachine('$env:home = "C:/tmp/fake"; bash ./install.sh'), true);
  assert.equal(setsFakeMachine("./install.sh"), false);
  assert.equal(setsFakeMachine('H=C:/Users/Tommy; HOME="$H" ./install.sh'), false);
  assert.equal(
    setsFakeMachine(
      'PATH="/c/Program Files/nodejs:$PATH" ./install.sh 2>&1 | tee "C:/Users/Tommy/AppData/Local/Temp/claude/s/1234/scratchpad/install.log"',
    ),
    false,
  );
  // A fake folder assigned after the run doesn't change the home it ran in.
  assert.equal(setsFakeMachine('HOME="$H" ./install.sh; H=/tmp/fake'), false);
});

// A throwaway repo that replays real dotfiles commits from 12/5 to 12/8 by
// subject and committer time: 0a8648c added the bare g hook at 6:23pm on 12/8
// and f3ee8c7 reverted it twenty minutes later.
function gitRepo() {
  const dir = tempFolder("retro-git-");
  const git = (args, date) => {
    const env = {
      ...process.env,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.com",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.com",
    };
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
  return { dir, commit, git };
}

function historyFixture() {
  const { dir, commit } = gitRepo();
  const shas = {};
  shas.old = commit("2026-12-05T10:00:00-08:00", "feat(hq): count review rounds in the digest", {
    "watch.mjs": "a\nb\nc\n",
    "CLAUDE.md": "one\ntwo\n",
  });
  shas.hook = commit(
    "2026-12-08T18:23:32-08:00",
    "feat(hooks): explain a bare g or go reply with a UserPromptSubmit hook",
    { "go-reply.sh": "echo g\necho go\n", "CLAUDE.md": "one\ntwo\ngo hook\n" },
  );
  // Fixes lines the week-old commit wrote, so it fixes nothing recent.
  shas.round = commit(
    "2026-12-08T18:35:47-08:00",
    "fix(hq): count a review round only once the last reviewer finished",
    { "watch.mjs": "a\nB\nc\n" },
  );
  // Adds lines and removes none, so there is nothing to trace back.
  shas.typings = commit(
    "2026-12-08T18:40:00-08:00",
    "fix(install): stop copying herdr's generated typings into the mods",
    { "install.sh": "skip typings\n" },
  );
  shas.revert = commit(
    "2026-12-08T18:43:22-08:00",
    "revert(hooks): remove the bare g or go UserPromptSubmit hook",
    { "go-reply.sh": null, "CLAUDE.md": "one\ntwo\n" },
    "Reverts 0a8648c.",
  );
  // A feature rewriting a recent line is new work, not a fix.
  shas.feat = commit("2026-12-08T19:00:00-08:00", "feat(install): say which typings it skipped", {
    "install.sh": "skip typings, and say so\n",
  });
  // A path with a space, and a removed line that reads like a diff header.
  shas.notes = commit("2026-12-08T19:10:00-08:00", "feat(docs): add a note", { "my notes.md": "keep\nadded\n" });
  shas.probe = commit("2026-12-08T19:12:00-08:00", "feat(lua): add a probe", {
    "probe.lua": "-- header\na\nb\nlocal x = 1\n",
  });
  shas.note = commit("2026-12-08T19:20:00-08:00", "fix(docs): drop the stray note", { "my notes.md": "keep\n" });
  // The removed `-- header` reads as `--- header` in the diff, before a second hunk.
  shas.lua = commit("2026-12-08T19:25:00-08:00", "fix(lua): drop the header and set x", {
    "probe.lua": "a\nb\nlocal x = 2\n",
  });
  return { dir, shas };
}

const DEC_8 = { since: Date.parse("2026-12-08T08:00:00Z"), until: Date.parse("2026-12-09T08:00:00Z") };

test("counts a fix or revert of lines another commit wrote in the 48 hours before", () => {
  const { dir, shas } = historyFixture();
  const found = recentFixes(dir, DEC_8);
  assert.equal(found.fixes, 5);
  assert.deepEqual(
    found.rows.map((r) => [r.sha, r.earlier.map((e) => e.sha)]),
    [
      [shas.revert, [shas.hook]],
      [shas.note, [shas.notes]],
      [shas.lua, [shas.probe]],
    ],
  );
  assert.equal(found.rows[0].earlier[0].minutes, 20);
  assert.match(found.rows[0].subject, /^revert\(hooks\)/);
});

test("a fixed line is traced through a merge, a rename and lines added above it", () => {
  const { dir, commit, git } = gitRepo(),
    on = (hour) => `2026-12-08T${hour}:00:00-08:00`;
  commit("2026-12-05T10:00:00-08:00", "feat: start", { "a.txt": "1\n2\n3\n4\n5\n6\n7\n8\n" });
  git(["switch", "-qc", "side"], on(10));
  const side = commit(on(10), "feat: a side line", { "a.txt": "1\n2\n3\n4\n5\n6\n7 side\n8\n" });
  git(["switch", "-q", "main"], on(11));
  commit(on(11), "feat: lines on top", { "a.txt": "x\ny\n1\n2\n3\n4\n5\n6\n7\n8\n" });
  git(["merge", "-q", "--no-edit", "side"], on(12));
  const merged = "x\ny\n1\n2\n3\n4\n5\n6\n7 side\n8\n";
  commit(on(13), "refactor: rename", { "a.txt": null, "b.txt": merged });
  const fix = commit(on(14), "fix: the side line", { "b.txt": merged.replace("7 side", "7") });
  const { rows } = recentFixes(dir, DEC_8);
  assert.deepEqual(
    rows.map((row) => [row.sha, row.earlier.map(({ sha }) => sha)]),
    [[fix, [side]]],
  );
});

test("leaves out a fix whose earlier commit was a day before the window's 48 hours", () => {
  const { dir } = historyFixture();
  const found = recentFixes(dir, {
    since: Date.parse("2026-12-07T08:00:00Z"),
    until: Date.parse("2026-12-08T08:00:00Z"),
  });
  assert.deepEqual(found, { fixes: 0, rows: [] });
});

test("the stories say what went another round, waited longest, is open or stayed broken", () => {
  const ask = (n, stands, hour, more = {}) => ({
      ...{ id: `ask-${n}`, ask: stands, asked: Date.parse(at(-20)), at: Date.parse(at(hour)), by: "nav", links: [] },
      ...more,
    }),
    decided = (id, hour, answer) => ({
      ...{ id, at: Date.parse(at(hour)), kind: "decided", title: "t", more: "", by: "nav", repo: "", links: [] },
      answers: [{ id: "7", key: "k7", title: "Which strip?", pick: "", ...answer }],
    }),
    back = decided("d1", 3, { note: "show me more", back: true }),
    lines = [
      ask(1, "next", -20, { title: "Waited a day" }),
      ask(2, "next", -20, { title: "Never done" }),
      ask(3, "live", -19, { title: "Came back" }),
      ask(3, "working", 2),
      ask(1, "live", 4),
      back,
      {
        ...{ id: "f1", at: Date.parse(at(5)), kind: "wrong", title: "The page went blank" },
        by: "x",
        more: "",
        links: [],
      },
    ],
    said = readStories(lines, DAY),
    titles = (key) => said[key].map(({ title }) => title);
  assert.deepEqual(titles("again"), ["Came back", "Which strip?"]);
  assert.deepEqual(
    said.again.map(({ waits }) => waits),
    [true, true],
  );
  assert.deepEqual(titles("waited"), ["Waited a day"]);
  assert.deepEqual(titles("open"), ["Never done", "Came back"]);
  assert.equal(said.broken.length, 1);
  // Answered the morning after, it still went another round and no longer waits.
  const later = readStories([...lines, decided("d2", 26, { pick: "a", says: "Bars" }), ask(2, "live", 27)], DAY);
  assert.deepEqual(
    later.again.map(({ title, waits }) => [title, waits]),
    [
      ["Came back", true],
      ["Which strip?", false],
    ],
  );
  assert.deepEqual(
    later.open.map(({ title }) => title),
    ["Came back"],
  );
  assert.deepEqual(readStories([], DAY).again, [], "a machine with no log has none");
  // One you've answered is with its session, whatever the log last said of it.
  const waiting = ask(4, "needs-you", 2, { title: "Pick a strip", questions: ["7"] }),
    stands = (...more) => readStories([waiting, ...more], DAY).open.map((one) => one.stands);
  assert.deepEqual(stands(), ["needs-you"]);
  assert.deepEqual(stands(decided("d3", 3, { pick: "a" })), ["working"]);
  // Fixed the morning after, past the day's end and past midnight, it's no longer broken. Another session's work says nothing.
  const shipped = (by) => ({
    ...{ id: `s-${by}`, at: Date.parse(at(27)), kind: "shipped", title: "The page draws", by, more: "", links: [] },
  });
  assert.equal(readStories([...lines, shipped("y")], DAY).broken.length, 1);
  assert.equal(readStories([...lines, shipped("x")], DAY).broken.length, 0);
  // An older push whose CI took longer ships after a red one, and main is still red.
  const push = (id, went, began, ended) => ({
      ...{
        id: `push-${id}`,
        push: went,
        sha: id.repeat(10),
        title: `fix: ${id}`,
        session: "s",
        by: "nav",
        repo: "shop",
      },
      ...{ branch: "main", since: Date.parse(at(began)), at: Date.parse(at(ended)) },
      links: [`https://github.com/me/shop/actions/runs/${ended}`],
    }),
    red = [
      {
        id: "c",
        at: Date.parse(at(3)),
        closed: true,
        session: "s",
        by: "nav",
        repo: "shop",
        title: "Done",
        sha: "aaaaaaaaaa",
      },
      push("b", "failed", 5, 6),
      push("a", "passed", 2, 8),
    ];
  assert.equal(readStories(red, DAY).broken.length, 1);
  assert.equal(readStories([...red, push("d", "passed", 9, 10)], DAY).broken.length, 0);
});

test("a question picked again isn't still open because another session's has the same small number", () => {
  const one = (id, hour, by, title, answer) => ({
      ...{ id, at: Date.parse(at(hour)), kind: "decided", title: "t", more: "", by, repo: "", links: [] },
      answers: [{ id: "1", key: `k-${by}`, title, pick: "", ...answer }],
    }),
    back = { note: "again", back: true },
    { again } = readStories(
      [
        one("o", -90, "old", "Which menu?", back),
        one("n1", 3, "nav", "Which strip?", back),
        one("n2", 4, "nav", "Which strip?", { pick: "a", says: "Bars" }),
      ],
      DAY,
    );
  assert.deepEqual(
    again.map(({ title, waits }) => [title, waits]),
    [["Which strip?", false]],
  );
});

test("an error seen once is left out of the digest, and still counted for the rules that should stop it", () => {
  const dir = tempFolder("retro-once-"),
    file = join(dir, "projects", "C--one", "aaaa.jsonl"),
    date = new Date(DAY.since + 12 * 3600e3);
  mkdirSync(dirname(file), { recursive: true });
  const entries = [bash("t1", "npm install", 1), fail("t1", "Exit code 1\nthis project uses another manager", 1)];
  writeFileSync(file, entries.map((one) => `${JSON.stringify(one)}\n`).join(""));
  utimesSync(file, date, date);
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY });
  assert.equal(data.errors.length, 0);
  assert.equal(tracesOf(data).filter((row) => /^Error .*npm install/.test(row)).length, 1);
});

test("OpenCode includes HQ after midnight, separates helpers and worker mail, and keeps private text out of the digest", () => {
  const home = tempFolder("retro-open-"),
    openCodeDb = join(home, "opencode.db"),
    window = localDay("2026-12-26", Date.parse("2026-12-28")),
    opts = { projectsDir: join(home, "projects"), closeDirs: [], window, openCodeDb },
    midnight = +new Date("2026-12-27T00:01:28"),
    secret = "FAKE-TEST-not-a-real-secret",
    db = new DatabaseSync(openCodeDb);
  db.exec(`
    CREATE TABLE session_v2 (id TEXT, parent_id TEXT, title TEXT, directory TEXT);
    CREATE TABLE session_message (session_id TEXT, seq INTEGER, type TEXT, time_created INTEGER, data TEXT);
    CREATE TABLE session_part (session_id TEXT, ordinal INTEGER, type TEXT, time_created INTEGER, data TEXT);
  `);
  const session = db.prepare("INSERT INTO session_v2 VALUES (?, ?, ?, ?)"),
    message = db.prepare("INSERT INTO session_message VALUES (?, ?, ?, ?, ?)"),
    tool = db.prepare("INSERT INTO session_part VALUES (?, ?, 'tool', ?, ?)"),
    say = (seq, text, time, metadata) => message.run("ses_main", seq, "user", time, JSON.stringify({ text, metadata }));
  session.run("ses_main", null, "hq", MAIN);
  session.run("ses_child", "ses_main", secret, TREE);
  // HQ's worker in a worktree is a start, and one that began the day before isn't.
  for (const [id, time] of [
    ["ses_worker", midnight],
    ["ses_older", window.since - 5],
  ]) {
    session.run(id, null, secret, TREE);
    message.run(id, 1, "user", time, JSON.stringify({ text: "<hc>go</hc>" }));
    message.run(id, 2, "idle", midnight, "{}");
  }
  for (let i = 0; i < 16; i++) {
    session.run(`ses_other${i}`, null, secret, MAIN);
    message.run(`ses_other${i}`, 1, "user", window.since + i, JSON.stringify({ text: secret }));
  }
  message.run("ses_other0", 2, "user", window.since + 20, JSON.stringify({ text: secret }));
  say(1, "stop", window.since - 1);
  say(2, "hello", window.since);
  say(4, `why did this fail? password=${secret}`, midnight);
  say(5, "no, from a worker", midnight, { sessionOrigin: { id: "ses_child" } });
  say(6, "<hc from='worker'>stop</hc>", midnight);
  say(7, "wait", window.until);
  message.run("ses_child", 1, "user", midnight, JSON.stringify({ text: "stop, a helper brief" }));
  const use = JSON.stringify({
    model: { id: "gpt-6" },
    tokens: { input: 10, output: 3, reasoning: 2, cache: { read: 20, write: 1 } },
    credentialID: secret,
  });
  for (const id of ["ses_main", "ses_child"]) message.run(id, 8, "assistant", midnight, use);
  message.run("ses_main", 9, "assistant", window.until, use);
  message.run("ses_main", 10, "idle", midnight, JSON.stringify({ outcome: "failed", error: secret }));
  const run = (i, command, exit, time = midnight) =>
    tool.run(
      "ses_main",
      i,
      time,
      JSON.stringify({
        name: "shell",
        state: { status: "completed", input: { command }, metadata: { exit }, content: secret },
      }),
    );
  run(1, `git push --force origin main --push-option=${secret}`, 0);
  run(2, "git push --delete origin old", 0);
  run(3, "git push origin main", 0, window.until);
  run(8, "git push -f", 0);
  run(9, "git push --force origin HEAD", 0);
  run(10, "git checkout main && git push -f", 0);
  run(11, "git push -f origin HEAD:dev/mine", 0);
  for (const n of [4, 6, 7]) run(n, "git status", 1);
  tool.run(
    "ses_main",
    5,
    midnight,
    JSON.stringify({
      name: "shell",
      state: { status: "completed", input: { workdir: TREE, command: "push-watch main" } },
    }),
  );
  tool.run("ses_child", 1, midnight, JSON.stringify({ name: "read", state: { status: "error", error: secret } }));
  db.close();
  const data = collect(opts),
    text = render(data).join("\n");
  assert.deepEqual(data.openCode.started, [midnight]);
  assert.equal(data.openCode?.sessions.length, 20);
  assert.equal(data.openCode.messages.length, 19);
  assert.equal(data.openCode.sessions.find((s) => s.id === "ses_main").tokens, 36);
  assert.equal(data.corrections.length, 1);
  assert.deepEqual(data.pushes.map((p) => p.shared).sort(), [false, true, true, true, true, true]);
  assert.equal(data.flags.filter((f) => f.text.includes("force push")).length, 4);
  assert.equal(
    data.allErrors.reduce((n, one) => n + one.count, 0),
    5,
  );
  assert.equal(text.match(/OpenCode exit 1/g)?.length, 1, "one group for the three errors");
  assert.match(text, /OpenCode.*20 sessions.*1 helper/);
  assert.ok(text.includes("12:01am hq ses_main:4"), "HQ after 16 earlier sessions");
  assert.match(text, /OpenCode user messages.*2 in HQ.*16 other sessions/);
  assert.ok(text.indexOf("12:01am hq ses_main:4") < text.indexOf("ses_other0:1"));
  assert.ok(!text.includes("ses_other0:2"));
  assert.ok(![text, ...tracesOf(data)].join("\n").includes(secret));
});

test("an absent or unreadable OpenCode database leaves Claude available and never creates a database", () => {
  const home = tempFolder("retro-empty-"),
    openCodeDb = join(home, "opencode.db");
  const digest = () =>
    render(collect({ projectsDir: join(home, "projects"), closeDirs: [], window: DAY, openCodeDb })).join("\n");
  assert.match(digest(), /OpenCode.*not found/);
  writeFileSync(openCodeDb, "FAKE-TEST-not-a-real-secret", { flag: "wx" });
  assert.match(digest(), /OpenCode.*couldn't be read/);
  assert.ok(!digest().includes("FAKE-TEST"));
});

test("run as a program, it prints the day and keeps what the rules found", () => {
  const home = tempFolder("retro-home-"),
    { status, stdout, stderr } = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("day.mjs", import.meta.url)), "2026-12-01"],
      { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } },
    );
  assert.equal(status, 0, stderr);
  assert.match(stdout, /2026-12-01/);
  const kept = readFileSync(join(home, ".local", "state", "retro", "better.jsonl"), "utf8");
  const { until, ...rest } = JSON.parse(kept);
  assert.deepEqual(rest, { day: "2026-12-01", found: {} });
  assert.equal(until, localDay("2026-12-01").until);
  assert.match(stdout, /Feedback to read: from /);
});

test("how long HQ's first words took is counted from each message, and one with none yet says so", () => {
  const told = [
    { ts: 1000, where: "hq:1", text: "is it live" },
    { ts: 4000, where: "hq:3", text: "and the other" },
    { ts: 90_000, where: "hq:9", text: "still there?" },
  ].map((one) => ({ ...one, file: "a", line: Number(one.where.slice(3)) }));
  // The one at 5000 was written before HQ had read the message typed at 4000, which it got two lines later.
  const words = [
    { ts: 500, file: "a", line: 0 },
    { ts: 5000, file: "a", line: 2 },
    { ts: 61_000, file: "a", line: 5 },
  ];
  assert.deepEqual(
    repliesOf(told, words).map(({ where, took }) => [where, took]),
    [
      ["hq:9", null],
      ["hq:3", 57_000],
      ["hq:1", 4000],
    ],
  );
});

test("HQ's transcript gives its replies and its stretches on autopilot, and a worker's message is neither", () => {
  const dir = tempFolder("retro-hq-"),
    project = join(dir, "projects", "C--Users-Tommy-Developer"),
    typed = (text, hour) => ({ ...prompt(text, hour), origin: { kind: "human" } });
  mkdirSync(project, { recursive: true });
  const entries = [
    { type: "agent-name", agentName: "hq" },
    typed("Back in the morning", -3),
    bash("a0", "date +%s > ~/.local/state/hq/autopilot", -2),
    typed("Is the search live?", 1),
    bash("a1", "gh run list", 1.01),
    says("It is, since noon.", 1.05),
    typed('<hc from="t2 nav-flicker">Which color?</hc>', 1.1),
    queued('\n\n<pasted_content id="1">\n<hc from="t2 nav-flicker">Done</hc>', 1.2),
    bash("a2", "date +%s > ~/.local/state/hq/autopilot; hc ls", 2),
    bash("a3", "bash x/start-worker.sh --load", 2.1),
    ok("a3", "start-worker: the computer is full: the processor is 91% busy", 2.1),
    queued("I'm back", 3),
    says("Dark mode is built.", 3.01),
    bash("a5", "cat wait.txt", 4),
    ok("a5", "reason: away\n", 4),
    bash("a6", "rm -f ~/.local/state/hq/autopilot; cat waits.md", 5),
    ok("a6", "`reason: away` means I've left", 5),
  ];
  const save = (name, list) =>
    writeFileSync(join(project, name), list.map((one) => JSON.stringify(one)).join("\n") + "\n");
  save("hhhh.jsonl", entries);
  const notice = (id, status, more = "") =>
    `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n<summary>${more}</summary>`;
  const cron = (id, input) => {
    const one = bash(id, "", 2.5);
    one.message.content = [{ type: "tool_use", id, name: "CronCreate", input }];
    return one;
  };
  // A worker is counted by its own first message in a worktree, whatever its brief opens with, and once.
  save("vvvv.jsonl", [{ ...typed("**Why:** add dark mode.", 2.25), cwd: TREE }, says("On it.", 2.26)]);
  save("uuuu.jsonl", [
    { ...typed("Began yesterday.", -5), cwd: TREE },
    { ...typed("Go on.", 2.5), cwd: TREE },
  ]);
  save("tttt.jsonl", [{ ...typed("Tidy up here.", 2.55), cwd: MAIN }]);
  // Set for a time that has come, and for one that hasn't.
  const then = new Date(at(5)),
    passed = `${then.getMinutes()} ${then.getHours()} * * *`,
    january = "0 9 1 1 *";
  save("wwww.jsonl", [
    { type: "agent-name", agentName: "dark-mode" },
    { ...typed("You are dark-mode, a worker HQ started. How come nothing is dark?", 2.2), cwd: TREE },
    says("On it.", 2.21),
    queued(notice("b1", "completed"), 2.3),
    prompt(notice("b1", "completed"), 2.31),
    prompt(notice("b2", "killed", "stopped because the system is running low on memory"), 2.4),
    cron("c1", { cron: passed, prompt: "Look at the push again and say how it went" }),
    cron("c2", { cron: passed, prompt: "Never comes back" }),
    cron("c4", { cron: january, prompt: "Look again in January" }),
    cron("c5", { prompt: "Refused, with no time" }),
    prompt("Look at the push again and say how it went", 2.6),
    bash("c3", "bash x/start-cloud.sh far-away b.md goal", 2.7),
    ok("c3", "session_0abc\nhttps://claude.ai/code/session_0abc\n", 2.7),
    typed(
      '<pasted_content id="2">\nMy comments on "Dark mode", from Docs (x/plan.md):\n\nComment 1 (a-b): on "How come"\n> How come it is dark?\nyes\n\nComment 2 (c-d): on "Colors"\nWhy is this not blue?\n</pasted_content>',
      2.8,
    ),
    {
      ...typed("", 2.9),
      message: { content: [{ type: "text", text: "Nice. How come the footer is still blank?" }, { type: "image" }] },
    },
  ]);
  const data = collect({ projectsDir: join(dir, "projects"), closeDirs: [], window: DAY }),
    hour = 3600e3;
  assert.deepEqual(data.jobs, ["completed", "low memory"]);
  assert.deepEqual(
    data.crons.map(({ ran, due }) => [ran, due]),
    [
      [true, true],
      [false, true],
      [false, false],
      [false, false],
    ],
  );
  assert.deepEqual([data.comments, data.clouds, data.refused], [2, 1, 1]);
  assert.deepEqual(
    data.raised.map(({ text }) => text),
    ["Why is this not blue?", "How come the footer is still blank?"],
  );
  assert.deepEqual(
    data.replies.map(({ text, took }) => [text, Math.round(took / 1000)]),
    [
      ["Is the search live?", 180],
      ["I'm back", 36],
    ],
  );
  assert.deepEqual(
    data.stretches.map((one) => [(one.from - DAY.since) / hour, (one.to - DAY.since) / hour, one.started, one.on]),
    [
      [0, 1, 0, false],
      [2, 3, 2, false],
      [4, 5, 0, false],
    ],
  );
  const open = {
    ...data,
    window: DAY,
    commits: [],
    stretches: [{ from: DAY.since, to: DAY.since + hour, on: true, gap: hour, started: 0 }],
  };
  assert.match(render(open).join("\n"), /to now, still on ·/);
  const shown = render({ ...data, commits: [], repos: [] }).join("\n");
  assert.match(shown, /HQ's first words back to you \(2, usually 3m\)\n {2}3m · hq:4 at/);
  assert.match(
    shown,
    /On autopilot, with 0 stretches under 15 minutes left out \(3\)\n.+\n {2}.+ to .+ · hq:9 · 2 started, longest without a start 45m/,
  );
});

test("a stretch on autopilot runs to the next message, with what started in it and its longest gap", () => {
  const min = 60_000;
  assert.deepEqual(
    stretchesOf({
      // Written again mid-stretch, it's still the same one.
      away: [
        { ts: 10 * min, where: "hq:5" },
        { ts: 20 * min, where: "hq:8" },
        { ts: 90 * min, where: "hq:40" },
      ],
      ended: [5 * min, 70 * min],
      started: [15 * min, 25 * min, 80 * min],
      since: 0,
      until: 100 * min,
    }),
    [
      { from: 10 * min, to: 70 * min, where: "hq:5", started: 2, gap: 45 * min, on: false },
      { from: 90 * min, to: 100 * min, where: "hq:40", started: 0, gap: 10 * min, on: true },
    ],
  );
  // One that was on as the day began counts from there, and one that was over by then doesn't.
  assert.deepEqual(
    stretchesOf({
      away: [
        { ts: -90 * min, where: "hq:1" },
        { ts: -20 * min, where: "hq:3" },
      ],
      ended: [-60 * min, 30 * min],
      started: [-10 * min, 10 * min],
      since: 0,
      until: 100 * min,
    }),
    [{ from: 0, to: 30 * min, where: "hq:3", started: 1, gap: 20 * min, on: false }],
  );
});

test("a day read again after its retro still stops where that retro did", () => {
  const home = tempFolder("retro-home-"),
    state = join(home, ".local", "state", "retro"),
    stop = Date.parse("2026-12-02T02:00:00Z");
  mkdirSync(state, { recursive: true });
  mkdirSync(join(home, "docs", "retro"), { recursive: true });
  writeFileSync(join(state, "better.jsonl"), `${JSON.stringify({ day: "2026-12-01", found: {}, until: stop })}\n`);
  writeFileSync(join(home, "docs", "retro", "Retro 2026-12-01.md"), "### This retro\n\nNothing was missed.\n");
  const { stdout, stderr } = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("day.mjs", import.meta.url)), "2026-12-01"],
    { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } },
  );
  assert.match(stdout, /Feedback to read: from \S+ to 2026-12-02T02:00:00\.000Z/, stderr);
  const lines = readFileSync(join(state, "better.jsonl"), "utf8").trim().split("\n");
  assert.equal(JSON.parse(lines.at(-1)).until, stop);
});
