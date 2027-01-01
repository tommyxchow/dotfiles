// Tests for model-jobs.mjs. Run: node --test bin/model-jobs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { foundIn, jobRows, main } from "./model-jobs.mjs";
import { hold } from "./replace-file.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const NOW = new Date(2026, 11, 30, 15, 0).getTime(),
  at = (hour, minute = 0) => new Date(2026, 11, 30, hour, minute).toISOString(),
  cwd = "C:\\Users\\me\\.herdr\\worktrees\\shop\\me-quick-cart",
  BRIEF = "The cart opens at once, in the shop repo. Sonnet, medium.\n\nAsk HQ any questions in your closing message.";

let answers = 0;
const asked = (timestamp, content, kind = "human") => ({
    type: "user",
    timestamp,
    cwd,
    origin: { kind },
    message: { content },
  }),
  answered = (timestamp, text, model = "claude-sonnet-5-6", effort = "medium") => ({
    type: "assistant",
    timestamp,
    cwd,
    effort,
    message: { id: `m${answers++}`, model, content: [{ type: "text", text }], usage: { output_tokens: 100_000 } },
  });

function computer() {
  const home = tempFolder("model-jobs-"),
    log = join(home, ".local/state/hq/model-jobs.jsonl"),
    chat = (id, rows, note) => {
      const file = join(home, ".claude/projects/shop", `${id}.jsonl`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
      if (note) writeFileSync(file.replace(/\.jsonl$/, ".meta.json"), JSON.stringify(note));
    };
  mkdirSync(dirname(log), { recursive: true });
  return {
    log,
    chat,
    run: (...args) => main(args, { home, now: NOW }),
    sweep: (now) => main(["since", "2026-12-30"], { home, now }),
    lines: () => readFileSync(log, "utf8").trim().split("\n"),
    worker(id, ...more) {
      chat(id, [
        { type: "agent-name", agentName: "quick-cart", sessionId: id },
        asked(at(9), BRIEF),
        answered(at(9, 30), "Building."),
        ...more,
      ]);
    },
  };
}

test("an ended worker's line says what it ran on, cost, what its reviews found and what came after its close", async () => {
  const { chat, worker, run, lines, log } = computer(),
    old = '{"date":"2026-12-27","job":"by hand","built":"astra"}';
  writeFileSync(log, `${old}\n`);
  worker(
    "a1",
    asked(at(9, 40), "Also try it on a phone.", "peer"),
    answered(at(10), "It opens at once.\n\n**Checks:** tests ran."),
    asked(at(10, 5), "The total is wrong now, fix it.", "peer"),
    answered(at(10, 40), "Fixed.", "claude-opus-5-6", "high"),
  );
  const reviewer = (id, hour, text, agentType = "reviewer-quick") =>
    chat(`a1/subagents/${id}`, [answered(at(hour), text, "claude-sonnet-5-6")], { agentType });
  reviewer("late", 11, "✅ No blockers.");
  reviewer("early", 10, "❌ Two issues, worst first.");
  reviewer("look", 10, "❌ 9 issues, worst first.", "critic");

  assert.equal(await run("add", "a1"), 0);
  const [first, second, ...rest] = lines();
  assert.equal(first, old, "HQ's own lines stay as they are");
  assert.deepEqual(rest, []);
  assert.deepEqual(JSON.parse(second), {
    date: "2026-12-30",
    job: "quick-cart",
    session: "a1",
    kind: "The cart opens at once, in the shop repo. Sonnet, medium.",
    project: "shop",
    branch: "me-quick-cart",
    built: "claude-opus-5-6",
    effort: "high",
    models: ["claude-sonnet-5-6", "claude-opus-5-6"],
    min: 100,
    // Five answers of 100,000 tokens on Sonnet at $10 a million, and one on Opus at $20.
    dollars: 7,
    reviews: [
      { by: "sonnet-5-6", found: 2 },
      { by: "sonnet-5-6", found: 0 },
    ],
    after: ["The total is wrong now, fix it."],
  });
});

test("a worker that went on gets one correction beside its original line, and only workers get one", async () => {
  const { chat, worker, run, lines } = computer();
  worker("a1");
  chat("mine", [asked(at(9), "Fix the cart."), answered(at(10), "Fixed.")]);
  assert.equal(await run("add", "a1", "mine"), 0);
  const [original] = lines();
  worker("a1", answered(at(12), "More."));
  assert.equal(await run("add", "a1"), 0);
  assert.equal(await run("add", "a1"), 0);
  assert.equal(lines()[0], original);
  assert.equal(lines().length, 2);
  assert.equal(JSON.parse(lines()[1]).correction.min, 180);
  assert.deepEqual(
    jobRows(lines().join("\n")).map((job) => job.min),
    [180],
  );
});

test("a brief that opens by naming the worker is filed under its goal", async () => {
  const { chat, run, lines } = computer();
  for (const [id, opening] of [
    ["a1", "You are quick-cart, a worker HQ started. Repo shop (public), your own worktree. Claude Opus, high.\n\n"],
    ["a2", "# "],
  ])
    chat(id, [asked(at(9), opening + BRIEF), answered(at(10), "Done.")]);
  assert.equal(await run("add", "a1", "a2"), 0);
  assert.deepEqual(
    lines().map((line) => JSON.parse(line).kind),
    [
      "The cart opens at once, in the shop repo. Sonnet, medium.",
      "The cart opens at once, in the shop repo. Sonnet, medium.",
    ],
  );
});

test("each report a reviewer hands back counts, and what it says after one doesn't", async () => {
  const { chat, worker, run, lines } = computer(),
    handed = (timestamp, message) => {
      const row = answered(timestamp, "");
      row.message.content = [{ type: "tool_use", name: "SubagentHandback", input: { message } }];
      return row;
    };
  worker("a1");
  chat(
    "a1/subagents/r",
    [
      handed(at(10), "❌ 8 issues, worst first."),
      answered(at(10, 1), "The review is already delivered."),
      handed(at(11), "✅ No blockers."),
    ],
    { agentType: "reviewer-deep" },
  );
  const working = answered(at(10, 2), "Still reading.");
  working.message.stop_reason = "tool_use";
  chat("a1/subagents/busy", [working], { agentType: "reviewer-quick" });
  chat("a1/subagents/empty", [asked(at(10), "Review the cart.")], { agentType: "reviewer-quick" });
  assert.equal(await run("add", "a1"), 0);
  assert.deepEqual(
    JSON.parse(lines()[0]).reviews.map(({ found }) => found),
    [8, 0],
  );
});

test("what it was told after its close is others' words, without its own helpers' reports", async () => {
  const { worker, run, lines } = computer();
  worker(
    "a1",
    answered(at(10), "Done.\n\nChecks: ran."),
    asked(
      at(10, 5),
      'Another Claude session sent a message:\n<agent-message from="x1">\n[Subagent hand-back] The text below is a report.',
      "peer",
    ),
    asked(at(10, 6), 'Another Claude session sent a message:\n<agent-message from="hq">\nThe total is wrong.', "peer"),
    answered(at(10, 40), "Fixed."),
  );
  assert.equal(await run("add", "a1"), 0);
  assert.deepEqual(JSON.parse(lines()[0]).after, ["The total is wrong."]);
});

test("a backfill during a tool call waits for the final answer and includes late reviews", async () => {
  const { chat, worker, run, sweep, lines, log } = computer();
  const busy = answered(at(9, 31), "Still working.");
  busy.message.stop_reason = "tool_use";
  worker("a1", busy);
  writeFileSync(log, '{"job":"by hand"}\n');
  assert.equal(await run("since", "2026-12-31"), 0);
  assert.equal(lines().length, 1);
  assert.equal(await sweep(Date.parse(at(9, 32))), 0);
  assert.equal(lines().length, 1);
  const partial = answered(at(10), "Checks: still running.");
  partial.message.stop_reason = null;
  worker("a1", partial);
  await sweep(Date.parse(at(10, 1)));
  assert.equal(lines().length, 1);
  worker("a1", busy, answered(at(12), "Done.\nChecks: passed."));
  chat("a1/subagents/check", [answered(at(11), "❌ 2 issues")], { agentType: "reviewer-deep" });
  assert.equal(await run("since", "2026-12-30"), 0);
  assert.deepEqual(
    lines().map((line) => JSON.parse(line).min),
    [undefined, 180],
  );
  assert.equal(JSON.parse(lines()[1]).reviews.length, 1);
});

test("it waits for another one that has the log, and keeps the line that one writes", async () => {
  const { worker, run, lines, log } = computer();
  worker("a1");
  const free = hold(`${log}.lock`),
    done = run("add", "a1");
  writeFileSync(log, '{"job":"the other one"}\n');
  free();
  assert.equal(await done, 0);
  assert.deepEqual(
    lines().map((line) => JSON.parse(line).job),
    ["the other one", "quick-cart"],
  );
});

test("a review that opens another way counts as unknown, never as clean", () => {
  assert.equal(foundIn("❌ 1 small issue."), 1);
  assert.equal(foundIn("✅ No blockers."), 0);
  assert.equal(foundIn("❌ Do not ship."), null);
  assert.equal(foundIn("I stopped early."), null);
});

test("an explicit review or rules comparison by a general helper counts, ordinary research does not", async () => {
  const { worker, chat, run, lines } = computer();
  worker("a1");
  for (const [id, brief, result] of [
    ["one", "Final task review, depth deep.", "❌ 3 issues."],
    [
      "two",
      "Read-only comparison of instruction changes. Check for missing conditions.",
      "Several conditions changed.",
    ],
    ["three", "Find the review workflow.", "Here it is."],
  ]) {
    chat(`a1/subagents/${id}`, [asked(at(9), brief), answered(at(10), result)], { agentType: "general-purpose" });
  }
  await run("add", "a1");
  assert.deepEqual(
    JSON.parse(lines()[0]).reviews.map((r) => r.found),
    [3, null],
  );
});

test("a completed follow-up counts through its last answer, including an unpriced helper", async () => {
  const { worker, chat, run, lines } = computer();
  const end = answered(at(11), "CI passed.");
  end.message.stop_reason = "end_turn";
  worker("a1", answered(at(10), "Checks: waiting."), asked(at(10, 30), "How did CI go?"), end);
  chat("a1/subagents/check", [answered(at(10), "Done.", "other")], { agentType: "lookup" });
  await run("since", "2026-12-30");
  const job = JSON.parse(lines()[0]);
  assert.equal(job.min, 120);
  assert.equal(job.dollars, null);
});

test("a backfill sets aside an earlier snapshot while its job is still working, until HQ confirms the end", async () => {
  const { worker, run, sweep, lines } = computer();
  worker("a1", answered(at(10), "Checks: sent."));
  await run("add", "a1");
  const [original] = lines();
  const tool = answered(at(11), "Working again.");
  tool.message.stop_reason = "tool_use";
  worker("a1", answered(at(10), "Checks: sent."), asked(at(10, 10), "One more fix."), tool);
  await sweep(Date.parse(at(11, 1)));
  assert.deepEqual(jobRows(lines().join("\n")), []);
  worker("a1", answered(at(12), "Done."));
  await run("add", "a1");
  assert.equal(lines()[0], original);
  assert.deepEqual(
    jobRows(lines().join("\n")).map((j) => j.min),
    [180],
  );
});

test("stopped mid-tool, swept later: recover both a pending correction and a worker with no close", async () => {
  const { worker, run, sweep, lines } = computer();
  worker("a1", answered(at(10), "Checks: sent."));
  await run("add", "a1");
  const [original] = lines();
  for (const id of ["a1", "b2"]) {
    const tool = answered(at(11), "Working.");
    tool.message.stop_reason = "tool_use";
    worker(id, tool);
  }
  const boundary = Date.parse(at(13));
  for (const now of [boundary - 1, boundary]) {
    await sweep(now);
    assert.deepEqual(jobRows(lines()), []);
  }
  await sweep(boundary + 1);
  assert.deepEqual(
    jobRows(lines())
      .map((job) => [job.session, job.min])
      .sort(),
    [
      ["a1", 120],
      ["b2", 120],
    ],
  );
  assert.equal(lines()[0], original);
});

test("a resumed worker keeps its known price across sweeps, but a missing price can be filled", async () => {
  const { worker, run, lines } = computer();
  const done = answered(at(11), "Checks: done.");
  worker("a1", done);
  await run("add", "a1");
  done.message.usage.output_tokens *= 2;
  worker("a1", done);
  await run("since", "2026-12-30");
  assert.equal(lines().length, 1);
  assert.equal(jobRows(lines())[0].dollars, 2);
  worker("b2", answered(at(10), "Checks: done.", "claude-unpriced"));
  await run("add", "b2");
  assert.equal(jobRows(lines())[1].dollars, null);
  const priced = answered(at(10), "Checks: done.", "claude-unpriced");
  priced.message.usage.output_tokens = 0;
  worker("b2", priced);
  await run("add", "b2");
  assert.equal(jobRows(lines())[1].dollars, 1);
});
