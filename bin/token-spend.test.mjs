// Tests for token-spend.mjs. Run: node --test bin/token-spend.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { UNITS_PER_DOLLAR, render, report } from "./token-spend.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
// 3pm local on 2026-12-06, so day boundaries fall at local midnight.
const NOW = new Date(2026, 11, 6, 15, 0).getTime();
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

function assistant({ id, ts, model = "claude-opus-5-5", usage, cwd = "C:\\work\\repo" }) {
  return JSON.stringify({
    parentUuid: null,
    isSidechain: false,
    message: { model, id, type: "message", role: "assistant", content: [{ type: "text", text: "ok" }], usage },
    type: "assistant",
    timestamp: ts,
    cwd,
  });
}

// One response written as two content-block entries, as Claude Code does.
function response(options) {
  const line = assistant(options);
  return `${line}\n${line}\n`;
}

function projects() {
  const dir = mkdtempSync(join(tmpdir(), "token-spend-"));
  const project = join(dir, "C--work-repo");
  mkdirSync(project, { recursive: true });
  const write = (relative, text, mtime) => {
    const file = join(project, relative);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, text);
    utimesSync(file, new Date(mtime), new Date(mtime));
  };
  return { dir, write };
}

const dollars = (units) => units / UNITS_PER_DOLLAR;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `expected $${expected}, got $${actual}`);

test("a response a resumed transcript repeats counts once, for the session that made it", () => {
  const { dir, write } = projects();
  const usage = {
    input_tokens: 10,
    cache_creation_input_tokens: 1000,
    cache_read_input_tokens: 100000,
    output_tokens: 500,
    cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1000 },
  };
  const first = response({ id: "msg_A", ts: at(6, 9), usage });
  write("aaaaaaaa-0000-0000-0000-000000000001.jsonl", '{"type":"agent-name","agentName":"original"}\n' + first, NOW - 3600_000);
  // The resumed session's file starts with the earlier history, then its own call.
  const resumed = first + response({ id: "msg_B", ts: at(6, 11), usage });
  write("bbbbbbbb-0000-0000-0000-000000000002.jsonl", '{"type":"agent-name","agentName":"resumed"}\n' + resumed, NOW);

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  // 10 x $4 + 1,000 x $8 + 100,000 x $0.20 + 500 x $20, per million: $0.03804 a call.
  assert.equal(data.total.calls, 2);
  close(dollars(data.total.units), 2 * 0.03804);
  assert.deepEqual(
    data.bySession.map((s) => [s.label, s.calls]),
    [
      ["original", 1],
      ["resumed", 1],
    ],
  );
});

test("a subagent's calls roll up under its session, with their share", () => {
  const { dir, write } = projects();
  const id = "cccccccc-0000-0000-0000-000000000003";
  write(`${id}.jsonl`, response({ id: "msg_main", ts: at(6, 9, 5), usage: { input_tokens: 0, output_tokens: 3000 } }), NOW);
  write(
    `${id}/subagents/agent-1.jsonl`,
    response({ id: "msg_sub", ts: at(6, 9, 10), usage: { input_tokens: 0, output_tokens: 1000 } }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  assert.equal(data.bySession.length, 1);
  const [session] = data.bySession;
  // An unnamed session goes by its folder and start time.
  assert.equal(session.label, "repo 12-06 9:05am");
  close(dollars(session.units), 0.08);
  close(dollars(session.sub.units), 0.02);
  assert.match(render(data), /repo 12-06 9:05am .* 25%$/m);
});

test("the by-day, by-model, and by-session totals each add up to the total", () => {
  const { dir, write } = projects();
  const big = { input_tokens: 7, cache_creation_input_tokens: 333, cache_read_input_tokens: 4321, output_tokens: 99 };
  write(
    "dddddddd-0000-0000-0000-000000000004.jsonl",
    response({ id: "m1", ts: at(5, 23, 50), usage: big }) +
      response({ id: "m2", ts: at(6, 0, 10), model: "claude-haiku-5-5", usage: big }) +
      response({ id: "m3", ts: at(6, 10), model: "claude-fable-5-2", usage: big }),
    NOW,
  );
  write(
    "eeeeeeee-0000-0000-0000-000000000005.jsonl",
    response({ id: "m4", ts: at(4, 12), model: "claude-sonnet-5-5", usage: big }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 3, now: NOW });
  const sum = (rows) => rows.reduce((total, row) => total + row.units, 0);

  assert.equal(data.total.calls, 4);
  assert.deepEqual(
    data.byDay.map((d) => [d.label, d.calls]),
    [
      ["2026-12-04", 1],
      ["2026-12-05", 1],
      ["2026-12-06", 2],
    ],
  );
  assert.equal(sum(data.byDay), data.total.units);
  assert.equal(sum(data.byModel), data.total.units);
  assert.equal(sum(data.bySession), data.total.units);
});

test("today leaves out yesterday's calls", () => {
  const { dir, write } = projects();
  const usage = { input_tokens: 0, output_tokens: 1_000_000 };
  write(
    "ffffffff-0000-0000-0000-000000000006.jsonl",
    response({ id: "y", ts: at(5, 23, 59), usage }) + response({ id: "t", ts: at(6, 0, 1), usage }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  assert.equal(data.total.calls, 1);
  close(dollars(data.total.units), 20);
});

test("a model with no list price shows its tokens and stays out of the dollars", () => {
  const { dir, write } = projects();
  write(
    "11111111-0000-0000-0000-000000000007.jsonl",
    response({ id: "x", ts: at(6, 9), model: "claude-zephyr-9", usage: { input_tokens: 1200, output_tokens: 300 } }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const text = render(data);

  assert.equal(data.total.units, 0);
  assert.equal(data.total.unpricedTokens, 1500);
  assert.match(text, /claude-zephyr-9 +unpriced/);
  assert.match(text, /plus 1\.5K tokens on models with no list price/);
});

test("Haiku 5.5 bills a prompt over 100,000 tokens at its higher prices", () => {
  const { dir, write } = projects();
  write(
    "22222222-0000-0000-0000-000000000008.jsonl",
    response({ id: "short", ts: at(6, 9), model: "claude-haiku-5-5", usage: { input_tokens: 0, cache_read_input_tokens: 100_000, output_tokens: 0 } }) +
      response({ id: "long", ts: at(6, 9, 1), model: "claude-haiku-5-5", usage: { input_tokens: 1, cache_read_input_tokens: 100_000, output_tokens: 0 } }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  // 100,000 at $0.01, then 1 at $0.50 plus 100,000 at $0.05.
  close(dollars(data.total.units), 0.001 + 0.0000005 + 0.005);
});

test("a bad argument prints the usage and exits 2", () => {
  const result = spawnSync(process.execPath, [join(here, "token-spend.mjs"), "week"], { encoding: "utf8" });

  assert.equal(result.status, 2);
  assert.match(result.stderr, /usage: token-spend \[days\|today\]/);
});

test("--json prints only the days and the week's dollars, for Home to read", () => {
  const { dir } = projects(), home = join(dir, "home"), folder = join(home, ".claude", "projects", "p");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "a.jsonl"), response({ id: "msg_now", ts: new Date().toISOString(), usage: { input_tokens: 0, output_tokens: 1_000_000 } }));
  const run = (...args) => spawnSync(process.execPath, [join(here, "token-spend.mjs"), ...args], { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } });

  const found = JSON.parse(run("7", "--json").stdout);

  assert.equal(found.days, 7);
  assert.ok(found.dollars > 1, String(found.dollars));
  assert.deepEqual(Object.keys(found), ["days", "dollars"]);
  assert.equal(run("--json", "7").status, 2);
});

test("an unnamed resumed session goes by the time of its own first call", () => {
  const { dir, write } = projects();
  const usage = { input_tokens: 0, output_tokens: 100 };
  const first = response({ id: "msg_old", ts: at(6, 9, 5), usage });
  write("33333333-0000-0000-0000-000000000009.jsonl", first, NOW - 3600_000);
  write("44444444-0000-0000-0000-000000000010.jsonl", first + response({ id: "msg_new", ts: at(6, 13, 40), usage }), NOW);

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  assert.deepEqual(data.bySession.map((s) => s.label).sort(), ["repo 12-06 1:40pm", "repo 12-06 9:05am"]);
});

test("fast mode and US-only inference raise the price on the models they apply to", () => {
  const { dir, write } = projects();
  const million = { input_tokens: 1_000_000, output_tokens: 0 };
  write(
    "55555555-0000-0000-0000-000000000011.jsonl",
    response({ id: "fast-us", ts: at(6, 9), usage: { ...million, speed: "fast", inference_geo: "us" } }) +
      response({ id: "us-new", ts: at(6, 9, 1), model: "claude-sonnet-4-6", usage: { ...million, inference_geo: "us" } }) +
      response({ id: "us-old", ts: at(6, 9, 2), model: "claude-sonnet-4-5-20250929", usage: { ...million, inference_geo: "us" } }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const cost = (model) => dollars(data.byModel.find((m) => m.label === model).units);

  // Opus 5.5 at $4, doubled for fast and 1.1x for the US; Sonnet 4.6 at $3 x 1.1;
  // Sonnet 4.5 predates the US multiplier.
  close(cost("claude-opus-5-5"), 8.8);
  close(cost("claude-sonnet-4-6"), 3.3);
  close(cost("claude-sonnet-4-5-20250929"), 3);
});

test("Opus 5.6, Sonnet 5.6 and Haiku 4.5 count toward the dollars", () => {
  const { dir, write } = projects();
  const usage = {
    input_tokens: 1_000_000,
    cache_creation_input_tokens: 2_000_000,
    cache_read_input_tokens: 1_000_000,
    output_tokens: 1_000_000,
    cache_creation: { ephemeral_5m_input_tokens: 1_000_000, ephemeral_1h_input_tokens: 1_000_000 },
  };
  const us = { input_tokens: 1_000_000, output_tokens: 0, inference_geo: "us" };
  write(
    "77777777-0000-0000-0000-000000000013.jsonl",
    response({ id: "opus", ts: at(6, 9), model: "claude-opus-5-6", usage }) +
      response({ id: "sonnet", ts: at(6, 9, 1), model: "claude-sonnet-5-6", usage }) +
      response({ id: "haiku", ts: at(6, 9, 2), model: "claude-haiku-4-5-20251001", usage }) +
      response({ id: "opus-fast", ts: at(6, 9, 3), model: "us.anthropic.claude-opus-5-6", usage: { ...us, speed: "fast" } }) +
      response({ id: "haiku-us", ts: at(6, 9, 4), model: "claude-haiku-4-5", usage: us }),
    NOW,
  );

  const data = report({ projectsDir: dir, days: 1, now: NOW });
  const cost = (model) => dollars(data.byModel.find((m) => m.label === model).units);

  assert.equal(data.total.unpricedTokens, 0);
  close(cost("claude-opus-5-6"), 4 + 5 + 8 + 0.2 + 20);
  close(cost("claude-sonnet-5-6"), 2 + 2.5 + 4 + 0.1 + 10);
  close(cost("claude-haiku-4-5-20251001"), 1 + 1.25 + 2 + 0.1 + 5);
  // Fast doubles Opus 5.6 and US-only adds a tenth; Haiku 4.5 predates the US price.
  close(cost("us.anthropic.claude-opus-5-6"), 8.8);
  close(cost("claude-haiku-4-5"), 1);
});

test("5-minute and 1-hour cache writes are priced apart", () => {
  const { dir, write } = projects();
  const usage = {
    input_tokens: 0,
    cache_creation_input_tokens: 3_000_000,
    output_tokens: 0,
    cache_creation: { ephemeral_5m_input_tokens: 1_000_000, ephemeral_1h_input_tokens: 2_000_000 },
  };
  write("66666666-0000-0000-0000-000000000012.jsonl", response({ id: "split", ts: at(6, 9), usage }), NOW);

  const data = report({ projectsDir: dir, days: 1, now: NOW });

  // Opus 5.5: 1M at $5 plus 2M at $8.
  assert.equal(data.total.write5m, 1_000_000);
  assert.equal(data.total.write1h, 2_000_000);
  close(dollars(data.total.units), 21);
});
