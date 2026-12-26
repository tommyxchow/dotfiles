// Tests for live-spend.mjs, the counter behind an agent's card. Run: node --test bin/live-spend.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { COLUMNS, live } from "./live-spend.mjs";
import { UNITS_PER_DOLLAR, report } from "./token-spend.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const NOON = new Date(2026, 11, 6, 12, 0).getTime(),
  MINUTE = 60_000,
  HOUR = 60 * MINUTE;
const line = (more, at) => `${JSON.stringify({ ...more, timestamp: new Date(at).toISOString() })}\n`;
// $1 each, and written twice, as Claude Code does for one with two parts.
const reply = (id, at, { model = "claude-opus-5-5", output_tokens = 50_000 } = {}) =>
  line({ type: "assistant", message: { id: `msg_0000000000${id}`, model, usage: { output_tokens } } }, at).repeat(2);
const asks = (at) => line({ type: "user", message: { content: "a secret plan" } }, at);
const took = (durationMs, at) => line({ type: "system", subtype: "turn_duration", durationMs }, at);

function desk() {
  const home = tempFolder("live-spend-"),
    projectsDir = join(home, "projects"),
    state = join(home, "state", "live-spend.json"),
    path = (name) => join(projectsDir, "C--shop", name);
  return {
    state,
    path,
    projectsDir,
    add(name, text) {
      mkdirSync(dirname(path(name)), { recursive: true });
      appendFileSync(path(name), text);
    },
    // Terminal t1 runs session "one", and so on. One that isn't here has none.
    ask: (asked, now = NOON) =>
      live(Object.keys(asked), {
        file: state,
        projectsDir,
        now,
        find: async (address) => ({ address, pid: 7, id: asked[address] ?? undefined }),
      }),
  };
}

test("each response counts once, helpers too, and the total agrees with token-spend", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON - 24 * HOUR) + reply("a2", NOON - HOUR));
  d.add("one/subagents/agent-x.jsonl", reply("a3", NOON - HOUR));
  d.add("one/subagents/workflows/run-1/agent-x.jsonl", reply("a4", NOON - HOUR));
  d.add("two.jsonl", reply("b1", NOON - HOUR));
  const it = await d.ask({ t1: "one", t9: null });
  assert.deepEqual(it.by.t9, null, "one with no session file says nothing");
  assert.deepEqual([it.by.t1.all, it.by.t1.today, it.by.t1.helpers, it.total, it.others], [4, 3, 2, 4, [1]]);
  const { total } = report({ projectsDir: d.projectsDir, days: 1, now: NOON });
  assert.equal(total.units / UNITS_PER_DOLLAR, it.total);
});

test("only what was added is read the next time, and a line that's half written counts once it's whole", async () => {
  const d = desk(),
    [whole] = reply("a2", NOON).split("\n");
  d.add("one.jsonl", reply("a1", NOON - HOUR) + whole.slice(0, 40));
  assert.equal((await d.ask({ t1: "one" })).by.t1.all, 1);
  d.add("one.jsonl", whole.slice(40));
  assert.equal((await d.ask({ t1: "one" })).by.t1.all, 2, "a last line with no end yet");
  // What was read is never read again: this would count twice as much if it were.
  writeFileSync(
    d.path("one.jsonl"),
    readFileSync(d.path("one.jsonl"), "utf8").replaceAll("msg_0000000000a1", "msg_1111111111zz"),
  );
  d.add("one.jsonl", `\n${reply("a3", NOON)}`);
  assert.equal((await d.ask({ t1: "one" })).by.t1.all, 3);
});

test("a file that was written anew is counted from its start", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON - HOUR) + reply("a2", NOON - HOUR));
  await d.ask({ t1: "one" });
  writeFileSync(d.path("one.jsonl"), reply("a3", NOON));
  assert.equal((await d.ask({ t1: "one" })).by.t1.all, 1);
});

test("when it was used fills a session's own life, however long that was, and adds up to all of it", async () => {
  const MIN = MINUTE;
  for (const [long, step] of [
    [3 * MIN, 10_000],
    [10 * MIN, 20_000],
    [2 * HOUR, 3 * MIN],
    [9 * HOUR, 15 * MIN],
    [4 * 24 * HOUR, 3 * HOUR],
    [90 * 24 * HOUR, 48 * HOUR],
  ]) {
    const d = desk(),
      from = NOON - long;
    d.add("one.jsonl", reply("a1", from) + reply("a2", from + long / 2) + reply("a4", NOON));
    d.add("one/subagents/agent-x.jsonl", reply("a3", from + long / 2));
    const { all, when } = (await d.ask({ t1: "one" })).by.t1,
      at = (moment) => Math.floor((moment - when.start) / when.step);
    assert.deepEqual([when.step, when.from, when.until], [step, from, NOON], `${long / MIN} minutes`);
    assert.ok(when.cost.length <= COLUMNS && (long < 5 * MIN || when.cost.length > COLUMNS / 3), when.cost.length);
    assert.ok(when.start <= from && at(from) === 0 && at(NOON) === when.cost.length - 1, "it's as long as its life");
    assert.equal(
      when.cost.reduce((sum, one) => sum + one, 0),
      all,
    );
    assert.deepEqual([when.cost[0], when.cost[at(from + long / 2)], when.cost.at(-1)], [1, 2, 1]);
    assert.equal(when.helpers[at(from + long / 2)], 1);
  }
});

test("a step starts where the clock does, and what's read later joins its own", async () => {
  const d = desk(),
    from = NOON - 5 * HOUR + 7 * MINUTE;
  d.add("one.jsonl", reply("a1", from) + reply("a2", NOON));
  assert.equal((await d.ask({ t1: "one" })).by.t1.when.start, NOON - 5 * HOUR);
  // A helper's file can be read after what its session did later, and one can have been at it before the rest.
  d.add("one/subagents/agent-x.jsonl", reply("a3", from + MINUTE) + reply("a4", from - HOUR));
  const { when } = (await d.ask({ t1: "one" })).by.t1;
  assert.deepEqual([when.start, when.from], [NOON - 6 * HOUR, from - HOUR]);
  assert.deepEqual([when.cost[0], when.cost[60 / (when.step / MINUTE)]], [1, 2]);
});

test("a step of hours starts at one of the clock's own, wherever that is", async () => {
  const zone = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone; // By name, since on Windows deleting it later leaves the last one set.
  try {
    for (const name of ["America/Los_Angeles", "Asia/Kolkata", "UTC"]) {
      process.env.TZ = name;
      const d = desk(),
        noon = new Date(2026, 11, 6, 12, 0).getTime();
      d.add("one.jsonl", reply("a1", noon - 4 * 24 * HOUR + 50 * MINUTE) + reply("a2", noon));
      const { step, start } = (await d.ask({ t1: "one" }, noon)).by.t1.when,
        at = new Date(start);
      assert.deepEqual([step, at.getHours() % 3, at.getMinutes()], [3 * HOUR, 0, 0], name);
    }
  } finally {
    process.env.TZ = zone;
  }
});

test("what was counted before there was a chart is counted anew, times and all", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON - HOUR));
  await d.ask({ t1: "one" });
  const state = JSON.parse(readFileSync(d.state, "utf8"));
  state.v = 1;
  for (const key of ["cells", "from", "until"]) delete state.sessions.one[key];
  writeFileSync(d.state, JSON.stringify(state));
  d.add("one.jsonl", reply("a2", NOON));
  const { all, when } = (await d.ask({ t1: "one" })).by.t1;
  assert.deepEqual([all, when.from, when.until, when.cost[0], when.cost.at(-1)], [2, NOON - HOUR, NOON, 1, 1]);
});

test("one that has used nothing yet has no chart", async () => {
  const d = desk();
  d.add("one.jsonl", asks(NOON));
  d.add("two.jsonl", reply("b1", NOON));
  const { by } = await d.ask({ t1: "one", t2: "two" });
  assert.deepEqual([by.t1.all, by.t1.when, by.t2.when.cost], [0, null, [1]]);
});

test("a new day starts at none, and what a session used in all stays", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON));
  await d.ask({ t1: "one" });
  const next = await d.ask({ t1: "one" }, NOON + 24 * HOUR);
  assert.deepEqual([next.by.t1.all, next.by.t1.today, next.total], [1, 0, 0]);
});

test("the time at work is what its turns took, and never the hours before one", async () => {
  const d = desk();
  d.add(
    "one.jsonl",
    asks(NOON - 9 * HOUR) +
      reply("a1", NOON - 9 * HOUR + 9 * MINUTE) +
      took(10 * MINUTE, NOON - 9 * HOUR + 10 * MINUTE),
  );
  // A finished helper started this one, so nothing was asked, and Claude Code counts it from the words typed four hours before.
  d.add(
    "one.jsonl",
    reply("a2", NOON - 5 * HOUR) +
      reply("a3", NOON - 5 * HOUR + 9 * MINUTE) +
      took(4 * HOUR, NOON - 5 * HOUR + 10 * MINUTE),
  );
  assert.equal((await d.ask({ t1: "one" })).by.t1.worked, 20 * MINUTE);
  // Stopped after ten minutes, and nobody said anything for an hour and more.
  d.add("one.jsonl", asks(NOON - 3 * HOUR) + reply("a4", NOON - 3 * HOUR + 10 * MINUTE));
  // Words in the middle of a turn, which is still running, and an entry that was written too late.
  d.add(
    "one.jsonl",
    asks(NOON - HOUR) + reply("a5", NOON - 31 * MINUTE) + asks(NOON - 31 * MINUTE) + reply("a6", NOON - 40 * MINUTE),
  );
  d.add("one.jsonl", reply("a7", NOON));
  assert.equal((await d.ask({ t1: "one" })).by.t1.worked, 90 * MINUTE);
});

test("after an interruption or a local command, the idle hours aren't work", async () => {
  const d = desk(),
    says = (content, at) => line({ type: "user", message: { content } }, at);
  d.add("one.jsonl", asks(NOON - 6 * HOUR) + reply("a1", NOON - 6 * HOUR + 5 * MINUTE));
  d.add("one.jsonl", says("[Request interrupted by user]", NOON - 6 * HOUR + 5 * MINUTE));
  d.add("one.jsonl", says("<local-command-stdout>ok</local-command-stdout>", NOON - 5 * HOUR));
  d.add("one.jsonl", reply("a2", NOON - 10 * MINUTE) + took(HOUR, NOON));
  assert.equal((await d.ask({ t1: "one" })).by.t1.worked, 15 * MINUTE);
});

test("a model with no price stops the shares, since they'd be off", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON));
  d.add("two.jsonl", reply("b1", NOON, { model: "claude-opus-9" }));
  assert.deepEqual(await d.ask({ t1: "one" }), { at: NOON, unpriced: "claude-opus-9" });
});

test("one with no price before today has no line, and the rest keep theirs", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON - 24 * HOUR, { model: "claude-opus-9" }) + reply("a2", NOON));
  d.add("two.jsonl", reply("b1", NOON));
  const { by, total, others } = await d.ask({ t1: "one", t2: "two" });
  assert.deepEqual([by.t1, by.t2.all, total, others], [null, 1, 2, [1]]);
  // An older one that's read later doesn't hide today's.
  d.add(
    "two.jsonl",
    reply("b2", NOON, { model: "claude-opus-9" }) + reply("b3", NOON - 24 * HOUR, { model: "claude-opus-8" }),
  );
  assert.equal((await d.ask({ t1: "one", t2: "two" })).unpriced, "claude-opus-9");
});

test("sums at other prices are counted anew, so a price that was missing brings the line back", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON));
  await d.ask({ t1: "one" });
  const state = JSON.parse(readFileSync(d.state, "utf8"));
  state.priced = "last week's";
  state.sessions.one.all = 99;
  state.sessions.one.unpriced = { model: "claude-opus-5-5", at: NOON };
  writeFileSync(d.state, JSON.stringify(state));
  assert.equal((await d.ask({ t1: "one" })).by.t1.all, 1);
});

test("what a forked session's file repeats counts once today, and in all for both", async () => {
  const d = desk(),
    before = reply("a1", NOON - 2 * HOUR) + reply("a2", NOON - 2 * HOUR);
  d.add("one.jsonl", before);
  utimesSync(d.path("one.jsonl"), NOON / 1000 - 7200, NOON / 1000 - 7200);
  d.add("two.jsonl", before + reply("b1", NOON));
  utimesSync(d.path("two.jsonl"), NOON / 1000, NOON / 1000);
  const { by, total } = await d.ask({ t1: "one", t2: "two" });
  assert.deepEqual([by.t1.today, by.t2.today, total], [2, 1, 3]);
  assert.deepEqual([by.t1.all, by.t2.all], [2, 3]);
});

test("on a new day a window that can't count says nothing, not that nothing was used", async () => {
  const d = desk(),
    now = Date.now();
  d.add("one.jsonl", reply("a1", now - 24 * HOUR));
  await d.ask({ t1: "one" }, now - 24 * HOUR);
  writeFileSync(`${d.state}.lock`, "");
  assert.equal(await d.ask({ t1: "one" }, now), null);
});

test("while another window counts, this one hears what's known, or nothing before the first count", async () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON));
  mkdirSync(dirname(d.state), { recursive: true });
  writeFileSync(`${d.state}.lock`, "");
  const now = Date.now();
  assert.equal(await d.ask({ t1: "one" }, now), null);
  assert.ok(existsSync(`${d.state}.lock`), "it leaves the other one's lock");
  // One whose window died is taken over.
  assert.equal((await d.ask({ t1: "one" }, now + HOUR)).by.t1.all, 1);
  assert.ok(!existsSync(`${d.state}.lock`));
});

test("nothing that was said is kept", async () => {
  const d = desk();
  d.add("one.jsonl", asks(NOON - HOUR) + reply("a1", NOON));
  await d.ask({ t1: "one" });
  assert.doesNotMatch(readFileSync(d.state, "utf8"), /secret/);
});
