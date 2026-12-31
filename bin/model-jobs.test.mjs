// Tests for model-jobs.mjs. Run: node --test bin/model-jobs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { foundIn, main } from "./model-jobs.mjs";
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

test("a worker that went on has its line replaced, and only workers get one", async () => {
  const { chat, worker, run, lines } = computer();
  worker("a1");
  chat("mine", [asked(at(9), "Fix the cart."), answered(at(10), "Fixed.")]);
  assert.equal(await run("add", "a1", "mine"), 0);
  worker("a1", answered(at(12), "More."));
  assert.equal(await run("add", "a1"), 0);
  assert.deepEqual(
    lines().map((line) => JSON.parse(line).min),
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

test("filling in a day leaves out those before it, and catches up a line written while its worker still ran", async () => {
  const { worker, run, lines, log } = computer();
  worker("a1");
  writeFileSync(log, '{"job":"by hand"}\n');
  assert.equal(await run("since", "2026-12-31"), 0);
  assert.equal(lines().length, 1);
  assert.equal(await run("since", "2026-12-30"), 0);
  worker("a1", answered(at(12), "More."));
  assert.equal(await run("since", "2026-12-30"), 0);
  assert.deepEqual(
    lines().map((line) => JSON.parse(line).min),
    [undefined, 180],
  );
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
