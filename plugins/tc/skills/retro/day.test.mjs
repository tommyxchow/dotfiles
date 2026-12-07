// Tests for day.mjs. Run: node --test plugins/tc/skills/retro/day.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collect, errorKey, localDay, pushTarget, render } from "./day.mjs";

const DAY = { since: Date.parse("2026-12-06T08:00:00Z"), until: Date.parse("2026-12-07T08:00:00Z") };
const at = (hour) => new Date(DAY.since + hour * 3600e3).toISOString();
const MAIN = "C:/Users/Tommy/Developer/dotfiles";
const TREE = "C:/Users/Tommy/.herdr/worktrees/dotfiles/tommyxchow-a";

let calls = 0;
function bash(id, command, hour, cwd = TREE) {
  calls += 1;
  return { type: "assistant", timestamp: at(hour), cwd, message: { id: `m${calls}`, model: "claude-opus-5-5", usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "tool_use", id, name: "Bash", input: { command } }] } };
}
const fail = (id, text, hour) => ({ type: "user", timestamp: at(hour), message: { content: [{ type: "tool_result", tool_use_id: id, is_error: true, content: text }] } });
const prompt = (text, hour) => ({ type: "user", timestamp: at(hour), message: { content: text } });
const ok = (id, text, hour) => ({ type: "user", timestamp: at(hour), message: { content: [{ tool_use_id: id, type: "tool_result", content: [{ type: "text", text }] }] } });
const turnEnd = (hour) => ({ type: "system", subtype: "turn_duration", timestamp: at(hour), durationMs: 1 });

// A projects folder with two worker sessions, one subagent, and a closes folder.
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "retro-"));
  const project = join(dir, "projects", "C--worktree");
  const write = (file, entries) => {
    writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
    const date = new Date(DAY.since + 12 * 3600e3);
    utimesSync(file, date, date);
  };
  mkdirSync(join(project, "aaaa", "subagents"), { recursive: true });
  write(join(project, "aaaa.jsonl"), [
    { type: "agent-name", agentName: "alpha" },
    prompt("Budget: 10 minutes and 1M tokens.", 1),
    bash("t1", `cd ${MAIN} && git push origin main`, 1),
    fail("t1", "Exit code 1\nPreToolUse:Bash hook error: [command hook]: This is a pnpm project (pnpm-lock.yaml in C:/x/y)", 1),
    bash("t2", `git -C ${MAIN} push origin 3da4a4f:main`, 2),
    prompt("no, that's not what I asked", 3),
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
  // A lookup on the top model that ran only the next day, and a reviewer on it today.
  write(join(project, "aaaa", "subagents", "agent-y.jsonl"), [bash("s2", "ls", 30)]);
  writeFileSync(join(project, "aaaa", "subagents", "agent-y.meta.json"), JSON.stringify({ agentType: "lookup", description: "Count the calls", model: "claude-fable-5-2" }));
  write(join(project, "aaaa", "subagents", "agent-z.jsonl"), [bash("s3", "ls", 2)]);
  writeFileSync(join(project, "aaaa", "subagents", "agent-z.meta.json"), JSON.stringify({ agentType: "reviewer", description: "Review the diff and find defects", model: "claude-fable-5-2" }));
  // A session whose file changed today but that only ran the next day.
  // A session a worker started for itself, with no budget line, that HQ owes nothing.
  write(join(project, "eeee.jsonl"), [{ type: "agent-name", agentName: "helper" }, turnEnd(4)]);
  write(join(project, "dddd.jsonl"), [{ type: "agent-name", agentName: "tomorrow" }, bash("d1", "ls", 30)]);
  write(join(project, "bbbb.jsonl"), [
    { type: "agent-name", agentName: "beta" },
    prompt("Budget: 10 minutes and 1M tokens.", 3.9),
    bash("u1", "npm test", 4),
    fail("u1", "PreToolUse:Bash hook error: [command hook]: This is a pnpm project (pnpm-lock.yaml in D:/other/repo)", 4),
    bash("u2", "git push", 5, TREE),
    bash("u3", "./install.sh", 5),
    ok("u3", "  OK    links\n  WARN  hooksPath C:/x/hooks is outside the repo\n2026-12-06 WARN herdr_shell::engine: a reload stranded tasks\nWARN lines in command output (3)\n", 5),
    { ...turnEnd(4.5), pendingBackgroundAgentCount: 1 },
    turnEnd(5.5),
    prompt("<cross-session-message>no, stop</cross-session-message>", 5),
  ]);
  write(join(project, "cccc.jsonl"), [{ type: "agent-name", agentName: "hq" }, bash("h1", "hc ls", 3.2), bash("h2", "hc ls", 7)]);
  const closes = join(dir, "closes");
  mkdirSync(closes);
  writeFileSync(join(closes, "alpha.md"), "Done.\n\nChecks: local check ran, review skipped because docs only.\n");
  writeFileSync(join(closes, "beta.md"), "Done, no checks line here.\n");
  writeFileSync(join(closes, "gamma.md"), "Fixed both findings. The reviewer is checking them now.\n\nStill waiting on the review; I'll close once it finishes.\n");
  for (const name of ["alpha.md", "beta.md", "gamma.md"]) utimesSync(join(closes, name), new Date(DAY.since + 3600e3), new Date(DAY.since + 3600e3));
  // An earlier close by beta, archived with its time, that the later one replaces.
  const archive = join(dir, "closes-archive");
  mkdirSync(archive);
  writeFileSync(join(archive, "beta-2026-12-06-090000.md"), "First slice done, no checks line either.\n");
  utimesSync(join(archive, "beta-2026-12-06-090000.md"), new Date(DAY.since + 1800e3), new Date(DAY.since + 1800e3));
  return collect({ projectsDir: join(dir, "projects"), closeDirs: [closes, archive], window: DAY, commits: false });
}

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

test("marks a branch push from the main checkout, but not a push by sha or from a worktree", () => {
  const pushes = fixture().pushes.map((p) => ({ who: p.where.split(":")[0], shared: p.shared, bySha: p.bySha }));
  assert.deepEqual(pushes, [
    { who: "alpha", shared: true, bySha: false },
    { who: "alpha", shared: true, bySha: true },
    { who: "alpha", shared: false, bySha: false },
    { who: "beta", shared: false, bySha: false },
  ]);
});

test("pushTarget follows -C, then the last cd, then the session folder", () => {
  assert.equal(pushTarget(`git -C "${MAIN}" push`, TREE), MAIN);
  assert.equal(pushTarget(`cd /a && cd ${MAIN} && git push`, TREE), MAIN);
  assert.equal(pushTarget("git push", TREE), TREE);
  assert.equal(pushTarget('cd "$HOME/Developer/dotfiles" && git push origin main', TREE), "$HOME/Developer/dotfiles");
});

test("keeps typed corrections and interrupts, not messages from other sessions", () => {
  const data = fixture();
  assert.deepEqual(data.corrections.map((c) => c.text), ["no, that's not what I asked"]);
  assert.equal(data.interrupts.length, 1);
});

test("lists a gathering subagent on the top model", () => {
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

test("collects installer WARN lines from results that didn't fail", () => {
  const data = fixture();
  assert.deepEqual(data.warns.map((w) => [w.key, [...w.sessions]]), [["WARN hooksPath <path> is outside the repo", ["beta"]]]);
});

test("flags a worker's turn end that HQ made no call after for 15 minutes", () => {
  const late = fixture().lateWakes;
  assert.deepEqual(late.map((w) => [w.label, w.minutes]), [["beta", 90]]);
});

test("errorKey folds numbers, ids, and paths", () => {
  assert.equal(errorKey("Exit code 2\nfatal: bad object 3da4a4f at C:/x/y.txt line 12"), "fatal: bad object <id> at <path> line N");
});

test("doesn't count a push or post that a heredoc brief or quoted message only mentions", () => {
  const data = fixture();
  assert.equal(data.pushes.filter((p) => p.where.startsWith("alpha")).length, 3);
  assert.deepEqual(data.posts, []);
});

test("a past day lists only the sessions that made a call that day", () => {
  const labels = fixture().sessions.map((s) => s.label).sort();
  assert.deepEqual(labels, ["alpha", "beta", "hq"]);
});

test("a flagged row past the row cap still prints, ahead of the rest", () => {
  const empty = { flags: [], subagents: new Map(), topLookups: [], errors: [], denials: [], warns: [], lateWakes: [], interrupts: [], corrections: [], posts: [], closes: [], commits: [], sessions: [] };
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

test("flags a missing Checks: line only on a worker's last close, and not on a note that's still waiting", () => {
  const lines = render(fixture());
  assert.deepEqual(lines.filter((l) => l.includes("NO Checks: LINE")), ["  beta (closes) · NO Checks: LINE"]);
  assert.ok(lines.some((l) => l.includes("beta-2026-12-06-090000 (closes-archive) · earlier close, no Checks: line")));
  assert.ok(lines.some((l) => l.includes("gamma (closes) · mid-task note, no Checks: line")));
});
