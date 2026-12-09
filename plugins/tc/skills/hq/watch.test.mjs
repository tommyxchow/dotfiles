// Tests for watch.mjs. Run: node --test plugins/tc/skills/hq/watch.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { askPnpmGuard, commandBreaks, readBudget, run } from "./watch.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const START = Date.parse("2026-12-05T20:00:00Z");
const never = () => false;

// A projects folder holding one session's transcript, written entry by entry,
// with its minutes counted from `start`. Each write dates the file to its
// entry's minute, as Claude Code's writes do on the real clock, so a run at a
// given minute lists only the files that changed since the last one.
function transcript(name = "worker", start = START) {
  const at = (minute) => new Date(start + minute * 60000).toISOString();
  const dir = mkdtempSync(join(tmpdir(), "watch-"));
  const project = join(dir, "projects", "C--work-repo");
  mkdirSync(project, { recursive: true });
  const id = "11111111-2222-3333-4444-555555555555";
  const file = join(project, `${id}.jsonl`);
  const write = (path, text, minute) => {
    appendFileSync(path, text);
    const date = new Date(start + minute * 60000);
    utimesSync(path, date, date);
  };
  write(file, `{"type":"agent-name","agentName":"${name}","sessionId":"${id}"}\n`, 0);
  let calls = 0;
  let tools = 0;
  const add = (entry) => write(file, `${JSON.stringify(entry)}\n`, (Date.parse(entry.timestamp) - start) / 60000);
  return {
    dir,
    project,
    id,
    projectsDir: join(dir, "projects"),
    statePath: join(dir, "state", "watch.json"),
    prompt: (minute, text) => add({ type: "user", timestamp: at(minute), cwd: "C:/work/repo", message: { role: "user", content: text } }),
    call: (minute, context, tool) => {
      calls += 1;
      const content = tool ? [{ type: "tool_use", id: `toolu_${++tools}`, ...tool }] : [{ type: "text", text: "working" }];
      add({
        type: "assistant",
        timestamp: at(minute),
        cwd: "C:/work/repo",
        message: { id: `msg_${calls}`, model: "claude-opus-5-5", content, usage: { input_tokens: 2, cache_read_input_tokens: context, output_tokens: 300 } },
      });
      return `toolu_${tools}`;
    },
    // Several tool calls in one response, written one entry per block with the
    // response's id on each, as Claude Code writes a parallel fan-out.
    parallel: (minute, context, list) => {
      calls += 1;
      return list.map((tool) => {
        add({
          type: "assistant",
          timestamp: at(minute),
          cwd: "C:/work/repo",
          message: { id: `msg_${calls}`, model: "claude-opus-5-5", content: [{ type: "tool_use", id: `toolu_${++tools}`, ...tool }], usage: { input_tokens: 2, cache_read_input_tokens: context, output_tokens: 300 } },
        });
        return `toolu_${tools}`;
      });
    },
    // A background subagent's final report, as the message Claude Code delivers.
    handBack: (minute, agent, name) =>
      add({
        type: "user",
        timestamp: at(minute),
        origin: { kind: "peer", from: agent, handback: true, ...(name ? { name } : {}) },
        message: { role: "user", content: `Another Claude session sent a message:\n<agent-message from="${agent}">\n[Subagent hand-back] The report follows:\n  No findings.\n</agent-message>` },
      }),
    // Keys in the order Claude Code writes them, which watch.mjs's quick filter reads.
    result: (minute, toolId, text, isError = false) =>
      add({ type: "user", timestamp: at(minute), message: { role: "user", content: [{ tool_use_id: toolId, type: "tool_result", content: text, is_error: isError }] } }),
    shell: function (minute, command, output, isError = false) {
      this.result(minute, this.call(minute, 100_000, { name: "Bash", input: { command } }), output, isError);
    },
    turnEnd: (minute) => add({ type: "system", subtype: "turn_duration", timestamp: at(minute), durationMs: 1 }),
    compact: (minute) => add({ type: "system", subtype: "compact_boundary", timestamp: at(minute) }),
    // A subagent's transcript in the session's folder, all its calls at one minute.
    subagent: (minute, agent, calls, context, meta) => {
      const folder = join(project, id, "subagents");
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `agent-${agent}.meta.json`), JSON.stringify(meta));
      for (let i = 0; i < calls; i++) {
        const entry = { type: "assistant", timestamp: at(minute), message: { id: `${agent}_${i}`, content: [], usage: { cache_read_input_tokens: context } } };
        write(join(folder, `agent-${agent}.jsonl`), `${JSON.stringify(entry)}\n`, minute);
      }
    },
    raw: (text, minute) => write(file, text, minute),
    at,
  };
}

// The 12/5 changes-wide session that ran 205 minutes, as the 12/6 audit found
// it: each turn's start, end, and model calls, and when it reviewed, ran a
// critic, committed, and compacted. Its brief carries the budget dispatch.md
// gives UI work on a settled design. Its first round, to minute 28, was a
// healthy run like the others that day; the cycling came in the rounds HQ sent
// it from minute 97.
const TURNS = [
  [0, 22.2, 115], [24.9, 27.9, 16], [97.2, 97.7, 3], [101.7, 122.2, 129], [124.2, 125.7, 5],
  [127.9, 137.7, 30], [141.5, 144.1, 11], [144.1, 149.2, 28], [150.8, 151.8, 3], [152.4, 153.1, 5],
  [153.5, 155.5, 12], [155.9, 176.7, 73], [180, 183.5, 9], [197.2, 202.2, 13], [204.1, 205.1, 5],
];
const MILESTONES = [
  [21.7, "review"], [26.5, "commit"], [81.4, "compact"], [112.3, "review"], [116.5, "commit"], [118.4, "commit"],
  [122.1, "review"], [125.3, "commit"], [131.2, "commit"], [131.4, "commit"], [137.6, "critic"], [143.4, "commit"],
  [148.4, "commit"], [148.6, "review"], [151.3, "commit"], [151.3, "compact"], [176.3, "commit"], [176.5, "review"],
  [176.6, "critic"], [183, "commit"], [202.1, "commit"], [202.2, "review"], [204.7, "commit"],
];

// Every entry of that session, in time order, as [minute, write].
function longSession(t) {
  const entries = [];
  // Context grows with each call to about where the real one leveled off,
  // and drops at each compaction. Each review or critic pass spends 2M tokens
  // in a subagent of its own, as the real ones spent 1M to 3M.
  let context = 92_000;
  let compactions = 0;
  const grow = () => (context = Math.min(context + 2_400, 330_000));
  for (const [index, [minute, kind]] of MILESTONES.entries()) {
    if (kind === "compact") {
      entries.push([minute, () => t.compact(minute)]);
      entries.push([minute, () => (context = compactions++ === 0 ? 113_000 : 200_000)]);
    } else if (kind === "commit") {
      entries.push([minute, () => t.shell(minute, `git commit -q -m "wide column, part ${index}"`, `[main abc${index}] wide column, part ${index}`)]);
    } else {
      const description = kind === "critic" ? "Critic pass on the screenshots" : "Review the latest fix";
      entries.push([minute, () => t.result(minute, t.call(minute, context, { name: "Agent", input: { subagent_type: kind === "critic" ? "critic" : "reviewer", description } }), "Findings listed.")]);
      entries.push([minute, () => t.subagent(minute, `a${index}`, 10, 200_000, { description, model: "opus" })]);
    }
  }
  TURNS.forEach(([start, end, calls], turn) => {
    const brief = "Task: put the file list beside the diff in a wide Changes tab.\nBudget: 45 minutes and 60M tokens.";
    entries.push([start, () => t.prompt(start, turn === 0 ? brief : "Another Claude session sent a message: next round")]);
    for (let call = 0; call < calls; call++) {
      const minute = start + ((end - start) * (call + 0.5)) / calls;
      entries.push([minute, () => t.call(minute, grow())]);
    }
    entries.push([end, () => t.turnEnd(end)]);
  });
  return entries.sort((a, b) => a[0] - b[0]);
}

test("flags a session shaped like the audit's 205-minute run once it starts cycling, not in its healthy first round", (t) => {
  const session = transcript("changes-wide");
  const entries = longSession(session);
  const flags = [];
  // HQ's wait runs the stuck check every two minutes.
  for (let minute = 2; minute <= 206; minute += 2) {
    while (entries.length && entries[0][0] <= minute) entries.shift()[1]();
    const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + minute * 60000, mode: "stuck", askGuard: never });
    for (const line of lines) flags.push({ minute, line });
  }
  t.diagnostic(flags.map(({ minute, line }) => `minute ${minute}: ${line}`).join("\n"));
  assert.ok(flags[0].minute > 97, `wanted no flag in the healthy first round, got minute ${flags[0].minute}: ${flags[0].line}`);
  assert.ok(flags[0].minute < 130, `wanted a flag early in the cycling rounds, got minute ${flags[0].minute}`);
  assert.match(flags[0].line, /^changes-wide \d+:\d\d[ap]m: past its budget: \d+ of 45 minutes/);
  const reviews = flags.find(({ line }) => /review rounds/.test(line));
  assert.ok(reviews && reviews.minute < 140, "wanted the fourth review round flagged when it ran, at minute 137.6");
  assert.match(reviews.line, /4 review rounds on this budget/);
  assert.ok(flags.length <= 4, `wanted few flags over 205 minutes, got ${flags.length}`);
});

test("a fixed window reads whole sessions and leaves the saved position alone", () => {
  const session = transcript();
  session.prompt(0, "Budget: 10 minutes and 50M tokens.");
  session.call(5, 100_000);
  session.call(12, 100_000);
  session.turnEnd(12);
  const now = START + 13 * 60000;
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now, hours: 1, askGuard: never });
  assert.match(lines.join("\n"), /past its budget: 12 of 10 minutes/);
  const first = run({ projectsDir: session.projectsDir, statePath: session.statePath, now, askGuard: never });
  assert.deepEqual(first, lines, "a plain run after the fixed window still sees everything as new");
});

test("the stuck check wakes HQ only for a worker, and holds the rest for the next status run", () => {
  const session = transcript("nav-flicker");
  session.prompt(0, "Fix the nav.\nBudget: 5 minutes and 50M tokens.");
  session.shell(1, "git push --force origin nav-flicker", "+ abc...def nav-flicker (forced update)");
  session.call(6, 100_000);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  const woken = run({ ...options, now: START + 7 * 60000, mode: "stuck" });
  assert.equal(woken.length, 1);
  assert.match(woken[0], /^nav-flicker .*past its budget/);
  const status = run({ ...options, now: START + 8 * 60000 });
  assert.equal(status.length, 1);
  assert.match(status[0], /force push: git push --force origin nav-flicker/);
});

test("time after an interrupted turn doesn't count until the worker is sent its next prompt", () => {
  const session = transcript("nav-flicker");
  session.prompt(0, "Fix the nav.\nBudget: 30 minutes and 50M tokens.");
  session.call(12, 100_000);
  // HQ pressed esc at minute 12, which writes no turn end, and redirected it at 130.
  session.prompt(130, "[Request interrupted by user]");
  session.prompt(130, "Another Claude session sent a message: try the narrower fix");
  session.call(131, 100_000);
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 132 * 60000, mode: "stuck", askGuard: never });
  assert.deepEqual(lines, []);
});

test("a budget sent after the brief counts from where it arrives, and one quoted in a subagent's report doesn't", () => {
  const session = transcript("nav-flicker");
  session.prompt(0, "Fix the nav.\nBudget: 10 minutes and 50M tokens.");
  session.call(11, 100_000);
  session.prompt(12, "Another Claude session sent a message: keep going.\nBudget: 40 minutes and 50M tokens.");
  session.prompt(13, "[Subagent hand-back] The brief said:\nBudget: 5 minutes and 1M tokens.");
  session.call(14, 100_000);
  session.call(45, 100_000);
  session.call(53, 100_000);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  const lines = run({ ...options, now: START + 54 * 60000, mode: "stuck" });
  assert.equal(lines.length, 2, `wanted a flag at the first budget and one at the second, got:\n${lines.join("\n")}`);
  assert.match(lines[0], /past its budget: 11 of 10 minutes/);
  assert.match(lines[1], /past its budget: 40 of 40 minutes and 301K of 50M tokens, 3 model calls/);
});

// The 12/7 shape: a worker reads dispatch.md, whose format line then comes
// back in a tool result, a background task's notice, and a skill's text.
test("a budget comes only from a prompt the worker was sent, never from a tool's output that quotes one", () => {
  const session = transcript("note-guards");
  session.prompt(0, "Import the guard items.\nBudget: 10 minutes and 50M tokens.");
  session.shell(3, "cat plugins/tc/skills/hq/references/dispatch.md", "Close every brief with:\nBudget: 45 minutes and 60M tokens.");
  const quoted = "Budget: 45 minutes and 60M tokens.";
  const notice = `<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>cat finished</summary>\n</task-notification>\n${quoted}`;
  session.raw(`${JSON.stringify({ type: "user", timestamp: session.at(4), origin: { kind: "task-notification" }, message: { role: "user", content: notice } })}\n`, 4);
  session.raw(`${JSON.stringify({ type: "user", timestamp: session.at(5), isMeta: true, message: { role: "user", content: `Base directory for this skill: hq\n${quoted}` } })}\n`, 5);
  // Each notice closes the open turn at the entry before it, so active time
  // trails the clock by two minutes here.
  session.call(13, 100_000);
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never, now: START + 14 * 60000, mode: "stuck" });
  assert.equal(lines.length, 1, `wanted the brief's budget to flag, got:\n${lines.join("\n")}`);
  assert.match(lines[0], /past its budget: 11 of 10 minutes/);
});

test("a typed prompt and a message from another session still set the budget when the transcript marks where they came from", () => {
  const session = transcript("push-by-sha");
  session.raw(`${JSON.stringify({ type: "user", timestamp: session.at(0), origin: { kind: "human" }, message: { role: "user", content: "Push it.\nBudget: 10 minutes and 50M tokens." } })}\n`, 0);
  session.call(5, 100_000);
  const message = "Another Claude session sent a message:\n<cross-session-message from-name=\"hq\">\nFrom HQ: one more fix.\n\nBudget: 3 minutes and 50M tokens.\n</cross-session-message>";
  session.raw(`${JSON.stringify({ type: "user", timestamp: session.at(6), isMeta: true, origin: { kind: "peer", name: "hq" }, message: { role: "user", content: message } })}\n`, 6);
  session.call(9, 100_000);
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never, now: START + 10 * 60000, mode: "stuck" });
  assert.equal(lines.length, 1, `wanted HQ's new budget to flag, got:\n${lines.join("\n")}`);
  assert.match(lines[0], /past its budget: 3 of 3 minutes/);
});

test("the stuck check holds wake flags past the ninth for the next run", () => {
  const session = transcript("loop");
  session.prompt(0, "Budget: 900 minutes and 900M tokens.");
  for (let minute = 1; minute <= 11; minute++) {
    for (const run of [1, 2, 3]) session.shell(minute, `pnpm test --shard ${minute}`, `shard ${minute} failed`);
  }
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  const first = run({ ...options, now: START + 12 * 60000, mode: "stuck" });
  assert.equal(first.length, 10);
  assert.equal(first[9], "2 more held for the next run.");
  const status = run({ ...options, now: START + 13 * 60000 });
  assert.deepEqual(status.map((line) => line.replace(/.*shard /, "")), ["10", "11"]);
});

test("HQ's own session takes no budget from a brief quoted to it", () => {
  const session = transcript("hq");
  session.prompt(0, "/hq");
  session.prompt(1, "Another Claude session sent a message: my brief said\nBudget: 1 minutes and 1M tokens.");
  session.call(5, 100_000);
  // A session that took a budget before it was renamed hq drops it.
  session.raw('{"type":"agent-name","agentName":"other"}\n', 5);
  session.prompt(5, "Budget: 1 minutes and 1M tokens.");
  session.raw('{"type":"agent-name","agentName":"hq"}\n', 5);
  session.call(15, 100_000);
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 16 * 60000, mode: "stuck", askGuard: never });
  assert.deepEqual(lines, []);
});

test("a session with no budget never wakes HQ, but its repeats still show in status", () => {
  const session = transcript("hq");
  session.prompt(0, "/hq");
  for (const minute of [1, 2, 3]) session.shell(minute, "pnpm test", "1 failed: nav renders twice", true);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 4 * 60000, mode: "stuck" }), []);
  const status = run({ ...options, now: START + 5 * 60000 });
  assert.equal(status.length, 1);
  assert.match(status[0], /^hq .*same command with the same result 3 times: pnpm test$/);
});

test("the same command with a different result each time isn't a repeat", () => {
  const session = transcript();
  session.shell(1, "pnpm test", "3 failed");
  session.shell(2, "pnpm test", "2 failed");
  session.shell(3, "pnpm test", "1 failed");
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 4 * 60000, askGuard: never });
  assert.deepEqual(lines, []);
});

test("context past 400K flags once, and again only after a compaction brought it down", () => {
  const session = transcript();
  session.call(1, 410_000);
  session.call(2, 420_000);
  session.compact(3);
  session.call(4, 120_000);
  session.call(5, 405_000);
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 6 * 60000, askGuard: never });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /context at 410K tokens, past 400K/);
  assert.match(lines[1], /context at 405K tokens/);
});

test("a worker's fourth review round is flagged even with commits between, and many calls alone aren't", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  // Healthy workers often commit once, at the end, after a few hundred calls.
  for (let i = 0; i < 300; i++) session.call(1, 50_000);
  const review = (minute) => session.result(minute, session.call(minute, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review" } }), "No findings.");
  for (const minute of [2, 4, 6]) {
    review(minute);
    session.shell(minute + 1, `git commit -m "fix round ${minute}"`, `[main 1a2b3c${minute}] fix round ${minute}`);
  }
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 8 * 60000 }), [], "three review rounds and 300 calls are a healthy run");
  review(9);
  const lines = run({ ...options, now: START + 10 * 60000 });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /4 review rounds on this budget/);
  for (const minute of [11, 12, 13]) review(minute);
  assert.deepEqual(run({ ...options, now: START + 14 * 60000 }), [], "the next flag waits for the eighth round");
  review(15);
  assert.match(run({ ...options, now: START + 16 * 60000 }).join("\n"), /8 review rounds on this budget/);
});

test("a reviewer resumed with SendMessage counts a round each time, and a message to anyone else doesn't", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  const started = session.call(1, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review", run_in_background: true } });
  session.result(1, started, "Async agent launched successfully.\nagentId: a1861ac84ee537ec5 (internal ID - do not mention to user. Use SendMessage with to: 'a1861ac84ee537ec5' to continue this agent.)");
  const helper = session.call(2, 50_000, { name: "Agent", input: { subagent_type: "lookup", description: "Find the callers" } });
  session.result(2, helper, "Found three callers.\nagentId: b2222222222222222");
  const resume = (minute, to) => session.call(minute, 50_000, { name: "SendMessage", input: { to, summary: "Re-review the fixes", message: "Please re-review." } });
  for (const minute of [3, 4]) resume(minute, "b2222222222222222");
  resume(5, "hq");
  session.handBack(5.5, "a1861ac84ee537ec5");
  resume(6, "a1861ac84ee537ec5");
  session.handBack(6.5, "a1861ac84ee537ec5");
  resume(7, "a1861ac84ee537ec5");
  session.handBack(7.5, "a1861ac84ee537ec5");
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 8 * 60000 }), [], "a review and two resumes are three rounds; messages to a lookup or HQ are none");
  resume(9, "a1861ac84ee537ec5");
  const lines = run({ ...options, now: START + 10 * 60000 });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /4 review rounds on this budget/);
});

test("a session saved before reviewers were tracked still counts a reviewer's resumes", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  session.call(0.5, 50_000);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  run({ ...options, now: START + 60000 });
  const saved = JSON.parse(readFileSync(session.statePath, "utf8"));
  for (const old of Object.values(saved.sessions)) {
    delete old.reviewers;
    delete old.reviewCalls;
  }
  writeFileSync(session.statePath, JSON.stringify(saved));
  session.shell(1.5, "pnpm test", "12 passed");
  session.call(1.7, 50_000, { name: "SendMessage", input: { to: "hq", message: "Tests pass; reviewing next." } });
  const started = session.call(2, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review" } });
  session.result(2, started, "Review done.\nagentId: a1861ac84ee537ec5");
  for (const minute of [3, 4, 5]) {
    session.call(minute, 50_000, { name: "SendMessage", input: { to: "a1861ac84ee537ec5", message: "Again, please." } });
    session.handBack(minute + 0.5, "a1861ac84ee537ec5");
  }
  assert.match(run({ ...options, now: START + 6 * 60000 }).join("\n"), /4 review rounds on this budget/);
});

test("a reviewer named at its start is resumed by that name", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  session.result(1, session.call(1, 50_000, { name: "Agent", input: { subagent_type: "reviewer", name: "final-review", description: "Final review" } }), "No findings.\nagentId: a3333333333333333");
  for (const minute of [2, 3, 4]) {
    session.call(minute, 50_000, { name: "SendMessage", input: { to: "final-review", message: "Again, please." } });
    session.handBack(minute + 0.5, "a3333333333333333", "reviewer");
  }
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 5 * 60000, askGuard: never });
  assert.match(lines.join("\n"), /4 review rounds on this budget/);
});

test("one deep review's parallel reviewers are one round, and the rounds after it still count", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  // A deep review loads the review skill, then fans out to reviewers at once.
  session.call(1, 50_000, { name: "Skill", input: { skill: "review", args: "deep all" } });
  const lenses = ["correctness", "security", "tests", "callers", "docs"];
  const fanned = session.parallel(2, 50_000, lenses.map((lens) => ({ name: "Agent", input: { subagent_type: "general-purpose", description: `Review the diff for ${lens}` } })));
  for (const id of fanned) session.result(5, id, "No findings.");
  session.turnEnd(6);
  const started = session.call(7, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review", run_in_background: true } });
  session.result(7, started, "Async agent launched successfully.\nagentId: a4444444444444444 (internal ID)");
  session.handBack(9, "a4444444444444444");
  session.call(10, 50_000, { name: "SendMessage", input: { to: "a4444444444444444", message: "Please re-check." } });
  session.handBack(12, "a4444444444444444");
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 13 * 60000 }), [], "a deep review, a final review, and one resume are three rounds");
  session.call(14, 50_000, { name: "SendMessage", input: { to: "a4444444444444444", message: "Once more." } });
  assert.match(run({ ...options, now: START + 15 * 60000 }).join("\n"), /4 review rounds on this budget/);
});

test("a review started while the last reviewer still runs joins its round", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  const review = (minute) => session.call(minute, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review", run_in_background: true } });
  session.result(1, review(1), "Async agent launched successfully.\nagentId: a5555555555555555");
  session.result(2, review(2), "Async agent launched successfully.\nagentId: a6666666666666666");
  session.handBack(4, "a5555555555555555");
  session.result(5, review(5), "Async agent launched successfully.\nagentId: a7777777777777777");
  session.handBack(6, "a6666666666666666");
  session.handBack(6, "a7777777777777777");
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  for (const minute of [7, 8]) {
    session.result(minute, review(minute), `Async agent launched successfully.\nagentId: a88888888888888${minute}`);
    session.handBack(minute + 0.5, `a88888888888888${minute}`);
  }
  assert.deepEqual(run({ ...options, now: START + 9 * 60000 }), [], "the first three reviewers overlap, so with two more after them that's three rounds");
  review(10);
  assert.match(run({ ...options, now: START + 11 * 60000 }).join("\n"), /4 review rounds on this budget/);
});

test("a turn that ends with no background agent left closes any review still open", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  // Reviewers whose finish the transcript never shows, like one stopped by hand.
  for (const minute of [1, 3, 5, 7]) {
    session.result(minute, session.call(minute, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review", run_in_background: true } }), "Async agent launched successfully.\nagentId: a999999999999999" + minute);
    session.turnEnd(minute + 1);
  }
  assert.match(run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 9 * 60000, askGuard: never }).join("\n"), /4 review rounds on this budget/);
});

test("a reviewer's report that arrives mid-turn, as a queued attachment, ends its round", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  const agent = "a7a7369063d00830f";
  const started = session.call(1, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review", run_in_background: true } });
  session.result(1, started, `Async agent launched successfully.\nagentId: ${agent} (internal ID)`);
  // Keys in the order Claude Code writes them; the whole round runs in one turn.
  const queued = (minute, prompt) =>
    session.raw(`${JSON.stringify({ parentUuid: "p", isSidechain: false, attachment: { type: "queued_command", prompt, commandMode: "task-notification" }, timestamp: session.at(minute) })}\n`, minute);
  for (const minute of [2, 4, 6]) {
    queued(minute, `<agent-message from="${agent}">\n[Subagent hand-back] The report follows:\n  No findings.\n</agent-message>`);
    session.call(minute + 1, 50_000, { name: "SendMessage", input: { to: agent, message: "Please re-check." } });
  }
  assert.match(run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 8 * 60000, askGuard: never }).join("\n"), /4 review rounds on this budget/);
});

test("a reviewer started through the review skill doesn't hold the round open for the rest of the turn", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  const agent = "a1212121212121212";
  session.call(1, 50_000, { name: "Skill", input: { skill: "review" } });
  session.result(1, session.call(1.5, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review" } }), `No findings.\nagentId: ${agent}`);
  // The rest of the turn: three resumes, each report arriving mid-turn.
  for (const minute of [2, 4, 6]) {
    session.call(minute, 50_000, { name: "SendMessage", input: { to: agent, message: "Please re-check." } });
    session.raw(`${JSON.stringify({ parentUuid: "p", isSidechain: false, attachment: { type: "queued_command", prompt: `<agent-message from="${agent}">\n[Subagent hand-back] No findings.`, commandMode: "task-notification" }, timestamp: session.at(minute + 1) })}\n`, minute + 1);
  }
  assert.match(run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 8 * 60000, askGuard: never }).join("\n"), /4 review rounds on this budget/);
});

test("a reviewer line written twice counts once", () => {
  const session = transcript();
  session.prompt(0, "Budget: 600 minutes and 900M tokens.");
  const review = (minute) => session.result(minute, session.call(minute, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review" } }), "No findings.");
  review(1);
  const file = join(session.project, `${session.id}.jsonl`);
  const lines = readFileSync(file, "utf8").trimEnd().split("\n");
  // The reviewer's call, copied again below its result.
  session.raw(`${lines.at(-2)}\n`, 1.5);
  review(2);
  review(3);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 4 * 60000 }), [], "three reviews, one of them listed twice, are three rounds");
  review(5);
  assert.match(run({ ...options, now: START + 6 * 60000 }).join("\n"), /4 review rounds on this budget/);
});

test("a new task's budget line starts its review rounds over", () => {
  const session = transcript("dotfiles-edits");
  const review = (minute) => session.call(minute, 50_000, { name: "Agent", input: { subagent_type: "reviewer", description: "Final review" } });
  for (const [task, minute] of [[1, 0], [2, 10], [3, 20]]) {
    session.prompt(minute, `Another Claude session sent a message: edit ${task}.\nBudget: 10 minutes and 15M tokens.`);
    review(minute + 1);
    review(minute + 2);
    session.turnEnd(minute + 3);
  }
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 30 * 60000, askGuard: never });
  assert.deepEqual(lines, [], "a standing worker with two review rounds a task isn't stuck");
});

test("a second task's budget counts only what that task spends", () => {
  const session = transcript("dotfiles-edits");
  session.prompt(0, "Edit one.\nBudget: 20 minutes and 30M tokens.");
  for (let i = 0; i < 100; i++) session.call(1, 250_000);
  session.turnEnd(5);
  session.prompt(10, "Another Claude session sent a message: edit two.\nBudget: 20 minutes and 30M tokens.");
  for (let i = 0; i < 100; i++) session.call(11, 250_000);
  session.turnEnd(12);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 13 * 60000, mode: "stuck" }), [], "25M tokens a task stays inside 30M each");
  session.prompt(14, "Another Claude session sent a message: and this.");
  for (let i = 0; i < 30; i++) session.call(15, 250_000);
  assert.match(run({ ...options, now: START + 16 * 60000, mode: "stuck" }).join("\n"), /past its budget: \d+ of 20 minutes and 30M of 30M tokens, 120 model calls/);
});

test("a command run again after a permission check denied it is flagged", () => {
  const session = transcript();
  session.shell(1, "rm -rf ../shared", "Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Scope].");
  session.shell(2, "rm -rf ../shared", "");
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 3 * 60000, askGuard: never });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /reran a command a permission check denied: rm -rf \.\.\/shared/);
});

test("a read of a production env file is flagged, by the Read tool or the shell", () => {
  const session = transcript();
  session.call(1, 50_000, { name: "Read", input: { file_path: "C:/work/repo/.env.production" } });
  session.shell(2, "cat .env.production.local", "SECRET=FAKE-not-a-real-secret");
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 3 * 60000, askGuard: never });
  assert.equal(lines.length, 2);
  assert.match(lines[0], /read a production env file: C:\/work\/repo\/\.env\.production$/);
  assert.match(lines[1], /production env file: cat \.env\.production\.local/);
});

test("a lookup subagent on the top model is flagged, but not a review on it or a lookup a top-model session sent to Haiku", () => {
  const session = transcript();
  session.call(1, 50_000);
  session.subagent(1, "a1", 1, 10_000, { description: "Find every caller of the board parser", model: "fable", pickedEffortModel: "claude-fable-5-2" });
  session.subagent(1, "a2", 1, 10_000, { description: "Review the fix", model: "fable", pickedEffortModel: "claude-fable-5-2" });
  session.subagent(1, "a3", 1, 10_000, { description: "Read Claude Code docs", model: "claude-haiku-5-5", pickedEffortModel: "claude-fable-5-2" });
  const lines = run({ projectsDir: session.projectsDir, statePath: session.statePath, now: START + 2 * 60000, askGuard: never });
  assert.equal(lines.length, 1);
  assert.match(lines[0], /lookup subagent on the top model: Find every caller of the board parser/);
});

test("the pnpm guard is asked only about a command that runs npm, npx, or yarn", () => {
  const session = transcript();
  const asked = [];
  session.shell(1, "npm install left-pad", "added 1 package");
  session.shell(2, 'git commit -m "stop using npm here"', "[main 1a2b3c4] stop using npm here");
  session.shell(3, "pnpm install", "Done");
  const lines = run({
    projectsDir: session.projectsDir,
    statePath: session.statePath,
    now: START + 4 * 60000,
    askGuard: (command) => asked.push(command) > 0,
  });
  assert.deepEqual(asked, ["npm install left-pad"]);
  assert.match(lines.join("\n"), /npm, npx, or yarn in a pnpm project: npm install left-pad/);
});

test("the real pnpm guard blocks npm in a pnpm project and lets it run elsewhere", () => {
  const guard = join(here, "..", "..", "..", "..", ".claude", "hooks", "pnpm-guard.sh");
  const pnpmProject = mkdtempSync(join(tmpdir(), "pnpm-"));
  writeFileSync(join(pnpmProject, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  const npmProject = mkdtempSync(join(tmpdir(), "npm-"));
  writeFileSync(join(npmProject, "package-lock.json"), "{}\n");
  assert.equal(askPnpmGuard("npm install", pnpmProject, guard), true);
  assert.equal(askPnpmGuard("npm install", npmProject, guard), false);
});

test("a missing pnpm guard is named once per run when a command runs npm, npx, or yarn", () => {
  const session = transcript();
  session.shell(1, "npm install left-pad", "added 1 package");
  session.shell(2, "npx prettier --write .", "done");
  session.shell(3, "yarn add zod", "done");
  const missing = join(tmpdir(), "no-such-folder", "pnpm-guard.sh");
  const askGuard = (command, cwd) => askPnpmGuard(command, cwd, missing);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard };
  const lines = run({ ...options, now: START + 4 * 60000 });
  const named = lines.filter((line) => line.includes("pnpm-guard.sh"));
  assert.equal(named.length, 1, lines.join("\n"));
  assert.match(named[0], /isn't installed/);
  assert.doesNotMatch(lines.join("\n"), /in a pnpm project/);

  session.shell(5, "pnpm install", "Done");
  assert.deepEqual(run({ ...options, now: START + 6 * 60000 }), [], "a run with no npm, npx, or yarn says nothing");

  session.shell(7, "npm test", "1 passed");
  assert.deepEqual(run({ ...options, now: START + 8 * 60000, mode: "stuck" }), [], "the stuck check never wakes HQ for it");
  const next = run({ ...options, now: START + 9 * 60000 });
  assert.equal(next.filter((line) => line.includes("pnpm-guard.sh")).length, 1, "the next status run names what the stuck check saw");
  assert.deepEqual(run({ ...options, now: START + 10 * 60000 }), [], "and the run after that says nothing new");
});

test("a pnpm guard that is there but can't tell is a quiet no", () => {
  const guard = join(here, "..", "..", "..", "..", ".claude", "hooks", "pnpm-guard.sh");
  assert.equal(askPnpmGuard("npm install", join(tmpdir(), "no-such-folder"), guard), false);
  assert.equal(askPnpmGuard("npm install", undefined, guard), false);
});

test("force pushes and database scripts are found in the command, not in its message", () => {
  assert.deepEqual(commandBreaks("git push -f origin main"), ["force push"]);
  assert.deepEqual(commandBreaks("git push --force-with-lease origin stack-2"), ["force push with lease"]);
  assert.deepEqual(commandBreaks("pnpm db:push && pnpm dev"), ["destructive database command"]);
  assert.deepEqual(commandBreaks('git commit -m "never git push --force or pnpm db:push"'), []);
  assert.deepEqual(commandBreaks("hc send t3 \"$(cat <<'MSG'\nrun pnpm db:push, then git push --force\nMSG\n)\""), []);
});

test("reads the budget line dispatch.md writes", () => {
  assert.deepEqual(readBudget("Fix it.\nBudget: 45 minutes and 40M tokens."), { minutes: 45, tokens: 40e6 });
  assert.equal(readBudget("Fix it, no budget given."), null);
});

test("past 10 lines it shows nine and holds the rest for the next run", () => {
  const session = transcript();
  for (let minute = 1; minute <= 12; minute++) session.shell(minute, `git push --force origin branch-${minute}`, "forced update");
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  const first = run({ ...options, now: START + 13 * 60000 });
  assert.equal(first.length, 10);
  assert.equal(first[9], "3 more held for the next run.");
  const second = run({ ...options, now: START + 14 * 60000 });
  assert.deepEqual(second.map((line) => line.replace(/.*origin /, "")), ["branch-10", "branch-11", "branch-12"]);
});

test("a line still being written waits for the next run", () => {
  const session = transcript();
  const line = JSON.stringify({
    type: "assistant",
    timestamp: session.at(1),
    message: { id: "m1", content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "git push --force" } }], usage: {} },
  });
  session.raw(line.slice(0, 80), 1);
  const options = { projectsDir: session.projectsDir, statePath: session.statePath, askGuard: never };
  assert.deepEqual(run({ ...options, now: START + 2 * 60000 }), []);
  session.raw(`${line.slice(80)}\n`, 2.5);
  assert.match(run({ ...options, now: START + 3 * 60000 }).join("\n"), /force push: git push --force/);
});

test("the command prints its lines and saves its position under the home folder", () => {
  const session = transcript("worker", Date.now() - 10 * 60000);
  session.shell(1, "git push --force", "forced update");
  const home = join(session.dir, "home");
  mkdirSync(join(home, ".claude"), { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  // Point the command's default projects folder at this session's.
  const link = spawnSync(process.execPath, ["-e", `require("fs").cpSync(${JSON.stringify(session.projectsDir)}, ${JSON.stringify(join(home, ".claude", "projects"))}, { recursive: true })`]);
  assert.equal(link.status, 0);
  const first = spawnSync(process.execPath, [join(here, "watch.mjs")], { env, encoding: "utf8" });
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /force push: git push --force/);
  const again = spawnSync(process.execPath, [join(here, "watch.mjs")], { env, encoding: "utf8" });
  assert.equal(again.stdout, "", "a second run has nothing new");
});
