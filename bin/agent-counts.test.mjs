import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { splitUsage } from "./agent-counts.mjs";
import { localDay } from "./token-spend.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

function computer() {
  const home = tempFolder("agent-counts-");
  const write = (path, ...rows) => {
    const file = join(home, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
  };
  function run(...args) {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("./token-spend.mjs", import.meta.url)), "trial", ...args],
      {
        encoding: "utf8",
        env: { ...process.env, HOME: home, USERPROFILE: home, XDG_DATA_HOME: join(home, ".local/share") },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE|FAKE-TEST|\.jsonl|ses_example/);
    return args.includes("--text") ? result.stdout : JSON.parse(result.stdout);
  }
  return { home, write, run };
}

const timestamp = new Date(Date.now() - 1000).toISOString();
function answer(id, model = "claude-sonnet-5-6") {
  return {
    timestamp,
    type: "assistant",
    message: {
      id,
      model,
      content: [{ type: "text", text: "PRIVATE" }],
      usage: { input_tokens: 100, output_tokens: 10 },
    },
  };
}

test("the command counts each answer once, including helpers and skills restored after compaction", () => {
  const { write, run } = computer();
  const path = ".claude/projects/PRIVATE/";
  write(
    path + "one.jsonl",
    { attachment: { type: "instructions", files: [{ content: "a".repeat(80) }] } },
    answer("1"),
    answer("1"),
    { type: "system", subtype: "compact_boundary" },
    { attachment: { type: "invoked_skills", skills: [{ name: "PRIVATE", content: "a".repeat(40) }] } },
    answer("2"),
  );
  write(path + "two.jsonl", answer("1"), answer("2"));
  write(path + "one/subagents/a.jsonl", answer("3"));
  write(path + "one/subagents/a.meta.json", { agentType: "reviewer-quick" });
  write(path + "one/subagents/b.jsonl", answer("4"));
  write(path + "hq.jsonl", { type: "agent-name", agentName: "hq" }, answer("5"));
  const { claude, openCode } = run();
  assert.equal(claude.responses, 5);
  assert.equal(claude.tokens, 550);
  assert.equal(claude.setupTokens, 360);
  assert.deepEqual(claude.byRole, { hq: 0.0003, reviewers: 0.0003, helpers: 0.0003, instructions: 0.00006 });
  assert.equal(claude.setupPercent, 64);
  assert.equal(openCode, "unknown");
  assert.match(run("--text"), /64%/);
});

test("an unknown price spoils dollars but not tokens, and cache reads keep their own price", () => {
  const { write, run } = computer();
  write(".claude/projects/PRIVATE/one.jsonl", answer("a"), answer("b", "PRIVATE"));
  const { claude } = run();
  assert.equal(claude.total, "unknown");
  assert.equal(claude.setupPercent, "unknown");
  assert.equal(claude.tokens, 220);
  const split = splitUsage(
    { model: "claude-opus-5-6", usage: { cache_read_input_tokens: 100, input_tokens: 10, output_tokens: 5 } },
    { prefix: 80, later: 0 },
  );
  assert.equal(split.setupUnits, 160000);
  assert.equal(split.units, 1600000);
});

test("late HQ names apply to the whole chat and skill bodies count only when loaded", () => {
  const { write, run } = computer();
  write(".claude/projects/PRIVATE/hq.jsonl", answer("1"), { type: "agent-name", agentName: "hq" });
  write(
    ".claude/projects/PRIVATE/one.jsonl",
    { type: "user", message: { content: "Base directory for this skill: PRIVATE" } },
    answer("2"),
    { type: "user", isMeta: true, invokedSkill: "PRIVATE", message: { content: [{ text: "a".repeat(60) }] } },
    answer("3"),
    { type: "system", subtype: "compact_boundary" },
    answer("4"),
  );
  const { claude } = run();
  assert.equal(claude.setupTokens, 125);
  assert.equal(claude.byRole.hq, 0.0003);
});

function openCode(home) {
  const file = join(home, ".local/share/opencode/opencode.db");
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE session_v2(id TEXT, parent_id TEXT, title TEXT, directory TEXT, time_created INTEGER);
    CREATE TABLE session_message(id TEXT, session_id TEXT, type TEXT, seq INTEGER, time_created INTEGER, data TEXT);
    CREATE TABLE session_part(message_id TEXT, session_id TEXT, type TEXT, ordinal INTEGER, time_created INTEGER, data TEXT);`);
  const at = Date.now() - 120000;
  db.prepare("INSERT INTO session_v2 VALUES (?, NULL, ?, ?, ?)").run("ses_example", "PRIVATE", "/PRIVATE", at);
  const add = db.prepare("INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)");
  add.run("u", "ses_example", "user", 0, at, JSON.stringify({ text: "PRIVATE" }));
  for (const [seq, responseId] of ["r1", "r1", "r2"].entries()) {
    add.run(
      `m${seq}`,
      "ses_example",
      "assistant",
      seq + 1,
      at + seq,
      JSON.stringify({
        native: { responseId },
        model: { id: "gpt-6.3-astra-fast", variant: "medium" },
        tokens: { input: 90, cache: { read: 10 }, output: 9, reasoning: 1 },
        time: { completed: at + 60_000 },
        finish: "stop",
      }),
    );
  }
  db.prepare("INSERT INTO session_part VALUES (?, ?, 'tool', 1, ?, ?)").run(
    "m0",
    "ses_example",
    at,
    JSON.stringify({
      name: "skill",
      state: { status: "completed", input: { id: "PRIVATE" }, content: [{ text: "a".repeat(80) }] },
    }),
  );
  db.close();
}

test("OpenCode charges a skill to subsequent prompts, deduplicates native IDs and never invents a price", () => {
  const { home, run } = computer();
  openCode(home);
  const { openCode: result } = run();
  assert.equal(result.responses, 2);
  assert.equal(result.tokens, 220);
  assert.equal(result.byRole.instructions, 20);
  assert.equal(result.unit, "tokens");
});

test("a summary resets skills even without usage, and an unfinished answer cannot change an earlier count", () => {
  const { home, write, run } = computer();
  openCode(home);
  const db = new DatabaseSync(join(home, ".local/share/opencode/opencode.db"));
  const add = db.prepare("INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)");
  const at = Date.now() - 1000;
  add.run("c", "ses_example", "compaction", 4, at, "{}");
  for (const seq of [5, 6])
    add.run(
      `m${seq}`,
      "ses_example",
      "assistant",
      seq,
      at,
      JSON.stringify({
        tokens: { input: 100 },
        time: { completed: seq === 5 ? at : at + 3600_000 },
      }),
    );
  db.close();
  write(".claude/projects/PRIVATE/hq.jsonl", { type: "agent-name", agentName: "hq" }, answer("1"));
  const result = run();
  assert.equal(result.openCode.tokens, 320);
  assert.equal(result.openCode.setupTokens, 20);
  assert.equal(result.combined.tokens, 430);
  assert.equal(result.combined.setupTokens, 130);
  assert.equal(result.combined.setupPercent, 30.2);
  assert.equal(result.combined.largest, "hq");
  const [first, tokens] = result.text.split("\n");
  assert.match(first, /^Claude setup: .*list price.*hq/);
  assert.match(tokens, /about 30\.2%.*cached reads included/);
});

test("compare only matched briefs, once per session, without treating reports, follow-ups or absent checks as outcomes", () => {
  const { home, write, run } = computer();
  openCode(home);
  const db = new DatabaseSync(join(home, ".local/share/opencode/opencode.db"));
  const at = Date.now() - 90000;
  db.prepare("INSERT INTO session_v2 VALUES (?, ?, ?, ?, ?)").run("child", "ses_example", "PRIVATE", "/PRIVATE", at);
  db.prepare("INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)").run(
    "child-answer",
    "child",
    "assistant",
    0,
    at,
    JSON.stringify({ tokens: { input: 80 }, time: { completed: at } }),
  );
  db.close();
  const log = ".local/state/hq/";
  const job = {
    date: localDay(Date.now()),
    session: "one",
    job: "PRIVATE",
    kind: "FAKE-TEST",
    project: "PRIVATE",
    built: "claude-sonnet-5-6",
    effort: "medium",
    min: 10,
    dollars: 1,
    reviews: [],
    after: ["PRIVATE"],
  };
  const corrected = { ...job, min: 30, dollars: 3, reviews: [{ found: 5 }, { found: null }] };
  write(
    log + "model-jobs.jsonl",
    job,
    { correction: corrected },
    { ...job, session: "two", built: "claude-opus-5-6" },
    { ...job, session: "hard", built: "claude-opus-5-6", effort: "high" },
    { ...job, session: "unmatched" },
    { ...job, session: "old", date: "2020-01-01" },
    { ...job, session: "active" },
    { correction: { session: "active", pending: true } },
    { ...job, session: "elsewhere", built: "astra" },
    { ...job, session: undefined },
  );
  const start = Date.now() - 3600000;
  const evidence = { group: "tests", start, session: "one", job: "cart-test" };
  write(
    log + "model-job-evidence.jsonl",
    evidence,
    { ...evidence, confirmed: 2, repairs: ["abababa", "abababa"], checks: [{ id: 1, conclusion: "success" }] },
    { ...evidence, session: "two", job: "tax-test", checks: [{ id: 2, conclusion: "cancelled" }] },
    { ...evidence, session: "hard" },
    {
      ...evidence,
      session: "ses_example",
      job: "sale-test",
      externalReviews: 1,
      confirmed: 0,
      checks: [3, 3, 4].map((id) => ({ id, conclusion: "failure" })),
    },
    { ...evidence, session: "missing", job: "PRIVATE text" },
  );
  const result = run();
  assert.deepEqual(result.jobs.map((j) => j.job).sort(), ["cart-test", "sale-test", "tax-test"]);
  const cart = result.jobs.find((j) => j.job === "cart-test");
  assert.deepEqual(
    [cart.minutes, cart.dollars, cart.reviews, cart.confirmed, cart.fixes, cart.redChecks],
    [30, 3, 2, 2, 1, 0],
  );
  const sale = result.jobs.find((j) => j.job === "sale-test");
  assert.deepEqual(
    [sale.model, sale.minutes, sale.dollars, sale.reviews, sale.confirmed],
    ["Astra", 1, "unknown", 1, 0],
  );
  assert.equal(sale.redChecks, 2);
  assert.equal(sale.tokens, 300);
  const tax = result.jobs.find((j) => j.job === "tax-test");
  assert.deepEqual([tax.confirmed, tax.fixes, tax.redChecks], ["unknown", "unknown", "unknown"]);
  assert.match(result.text, /too few/i);
  assert.deepEqual(result.coverage, { claudeMatched: 2, claudeLogged: 4 });
  assert.match(run("--jobs", "--text"), /2 of 4 logged Claude jobs matched by hand/);
  assert.deepEqual(run("--jobs").jobs, result.jobs);
});
