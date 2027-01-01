// Tests for agent-work.mjs, which says what kind of work used the most. Run: node --test bin/agent-work.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dayOf } from "../herdr-app/shared/activity.js";
import { listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { planOf, readReviews, workOf } from "./agent-work.mjs";
import { analyze } from "./analytics.mjs";
import { UNITS_PER_DOLLAR } from "./token-spend.mjs";

const HOUR = 3_600_000,
  NOW = Date.now(),
  TODAY = dayOf(NOW);

// A made-up computer. One answer of 50,000 tokens out is a dollar.
function computer() {
  const home = tempFolder("agent-work-"),
    dir = join(home, ".local/state/analytics"),
    projects = join(home, ".claude/projects"),
    answer = (id, at = NOW - 1000) => ({
      type: "assistant",
      timestamp: new Date(at),
      message: { id, model: "claude-opus-5-6", usage: { output_tokens: 50000 } },
    });
  const write = (path, ...rows) => {
    const file = join(projects, "shop", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
    return file;
  };
  write("one.jsonl", { type: "user" }); // Helpers are only looked for beside their session.
  const helper = (name, agentType, ...ids) => {
    if (agentType) write(`one/subagents/${name}.meta.json`, { agentType });
    return write(`one/subagents/${name}.jsonl`, ...ids.map((id) => answer(id)));
  };
  const read = (more) => readReviews(dir, listTranscripts(projects, 0), { now: NOW, ...more });
  return { home, dir, write, answer, helper, read };
}
const dollarsOf = ({ days }, day = TODAY) => (days[day]?.one ?? 0) / UNITS_PER_DOLLAR;

test("only reviewers' files count as reviews, each answer once, and one that grew isn't counted twice", () => {
  const { helper, read } = computer();
  helper("a", "reviewer-quick", "1", "1", "2");
  helper("b", "lookup", "3");
  assert.equal(dollarsOf(read()), 2);
  assert.equal(dollarsOf(read()), 2);
  helper("a", "reviewer-quick", "1", "1", "2", "4");
  assert.equal(dollarsOf(read()), 3);
});

test("a helper whose kind isn't written down yet is asked again", () => {
  const { helper, read } = computer();
  helper("a", null, "1");
  assert.equal(dollarsOf(read()), 0);
  helper("a", "reviewer-deep", "1");
  assert.equal(dollarsOf(read()), 1);
});

test("with no time left it reads one file, says what's left, and goes on from there", () => {
  const { helper, read } = computer();
  for (const name of ["a", "b", "c"]) helper(name, "reviewer-quick", name);
  const sizes = [];
  for (let i = 0; i < 3; i++) {
    const it = read({ ms: 0 });
    sizes.push(it.unread.length);
    assert.ok(it.unread.every(({ isNew }) => isNew));
    assert.equal(dollarsOf(it), i + 1);
  }
  assert.deepEqual(sizes, [2, 1, 0]);
  for (const name of ["a", "b"]) helper(name, "reviewer-quick", name, `${name}2`);
  const grown = read({ ms: 0 });
  assert.deepEqual(
    grown.unread.map(({ isNew }) => isNew),
    [false],
  );
  assert.ok(grown.left > 0 && grown.left < 250, "only what was added is left");
});

test("what was counted stays when its file goes, and a broken count is made again", () => {
  const { dir, helper, read } = computer(),
    file = helper("a", "reviewer-quick", "1");
  read();
  rmSync(file);
  assert.equal(dollarsOf(read()), 1);
  helper("b", "reviewer-quick", "2");
  writeFileSync(join(dir, "reviews.json"), "{half");
  assert.equal(dollarsOf(read()), 1);
});

test("the saved count is left alone when nothing is new, and drops what's older than two months", () => {
  const { dir, write, answer, helper, read } = computer(),
    old = NOW - 70 * 24 * HOUR;
  helper("a", "reviewer-quick", "1");
  write("one/subagents/z.meta.json", { agentType: "reviewer-quick" });
  write("one/subagents/z.jsonl", answer("9", old));
  const it = read(),
    file = join(dir, "reviews.json"),
    was = statSync(file).mtimeMs;
  assert.deepEqual(Object.keys(it.days), [TODAY]);
  read();
  assert.equal(statSync(file).mtimeMs, was);
});

// ---- the shares

const day = (by, reviews, part) => ({ by, reviews, part });
const kindOf = (id) => id;
const shares = ({ rows }) => Object.fromEntries(rows.map(({ id, share }) => [id, Math.round(share * 100)]));

test("reviews come out of the helpers, and the kinds add up to all of it, the largest first", () => {
  const it = workOf([day({ workers: [20, 50], hq: [10, 0], own: [20, 0] }, { workers: 40 })], null, kindOf);
  assert.deepEqual(shares(it), { reviews: 40, workers: 20, own: 20, hq: 10, helpers: 10 });
  assert.equal(it.rows[0].id, "reviews");
  assert.ok(it.rows.length <= 5);
  assert.ok(it.rows.every(({ was }) => was === null));
  assert.equal(it.days, 1);
});

test("reviews never come to more than the helpers they're a part of", () => {
  assert.deepEqual(shares(workOf([day({ own: [5, 5] }, { own: 9 })], null, kindOf)), { own: 50, reviews: 50 });
});

test("the week before is there as shares of its own, its last day only as far as today has come", () => {
  const it = workOf(
    [day({ workers: [30, 0], hq: [10, 0] })],
    [day({ workers: [10, 0] }), day({ hq: [20, 0] }, {}, 0.5)],
    kindOf,
  );
  assert.deepEqual(
    it.rows.map(({ id, share, was }) => [id, share, was]),
    [
      ["workers", 0.75, 0.5],
      ["hq", 0.25, 0.5],
    ],
  );
});

test("a week of nothing has no shares, and one before with nothing is nothing to compare with", () => {
  assert.equal(workOf([day({}), day(undefined)], null, kindOf), null);
  assert.equal(workOf([day({ hq: [1, 0] })], [day({})], kindOf).rows[0].was, null);
});

test("the plan is as far as the newest week of it was seen, in the account that was seen last", () => {
  const note = (used, resets, at = NOW - HOUR, id = "7d") => ({ id, window: "7d", used, resets, at }),
    ends = NOW + 48 * HOUR;
  const limits = [
    note(91, NOW - 1, NOW - 50 * HOUR),
    note(99, ends, NOW - 3 * HOUR, "claude2-7d"),
    note(59, ends + 40_000),
    note(58, ends, NOW - 2 * HOUR),
    { id: "5h", window: "5h", used: 80, resets: ends, at: NOW },
  ];
  const plan = planOf(limits, NOW);
  assert.equal(plan.used, 59);
  assert.ok(Math.abs(plan.from - (ends - 7 * 24 * HOUR)) < 60_000);
  assert.equal(planOf([note(91, NOW - 1)], NOW), null, "one that has begun anew says nothing of now");
  assert.equal(planOf([], NOW), null);
});

test("the count Analytics saves has the kinds of work, with reviews apart and no name of a session", () => {
  const { home, write, answer, helper, dir } = computer();
  write("one.jsonl", { type: "agent-name", agentName: "PRIVATE" }, answer("m1"));
  write("two.jsonl", { type: "agent-name", agentName: "hq" }, answer("m2"));
  write("three.jsonl", { type: "agent-name", agentName: "landed-review" }, answer("m3"));
  helper("a", "reviewer-quick", "r1", "r2");
  helper("b", "lookup", "l1");
  assert.equal(analyze({ home, now: NOW }).left, 0);
  const { work } = JSON.parse(readFileSync(join(dir, "week.json"), "utf8"));
  assert.deepEqual(Object.fromEntries(work.rows.map(({ id, share }) => [id, share])), {
    reviews: 0.5,
    own: 0.1667,
    hq: 0.1667,
    helpers: 0.1667,
  });
  assert.equal(work.plan, null);
  assert.doesNotMatch(JSON.stringify(work), /PRIVATE/);
  assert.ok(existsSync(join(dir, "month.json")));
});
