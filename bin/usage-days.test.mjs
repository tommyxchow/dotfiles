// Tests for usage-days.mjs, which reads what each session used by the day. Run: node --test bin/usage-days.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { dayOf } from "../herdr-app/shared/activity.js";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { UNITS_PER_DOLLAR } from "./token-spend.mjs";
import { projectOf, readUsage, usageFile } from "./usage-days.mjs";

const NOON = new Date(2026, 11, 6, 12, 0).getTime(),
  HOUR = 3_600_000,
  DAY = 24 * HOUR;
const line = (more, at) => `${JSON.stringify({ ...more, timestamp: new Date(at).toISOString() })}\n`;
// $1 each, and written twice, as Claude Code does for one with two parts.
const reply = (id, at, { model = "claude-opus-5-5", output_tokens = 50_000 } = {}) =>
  line(
    { type: "assistant", cwd: "/code/shop", message: { id: `msg_0000000000${id}`, model, usage: { output_tokens } } },
    at,
  ).repeat(2);

function desk() {
  const home = tempFolder("usage-days-"),
    projectsDir = join(home, "projects"),
    dir = join(home, "state"),
    path = (name) => join(projectsDir, "C--shop", name);
  return {
    dir,
    path,
    projectsDir,
    // Its last change is `at`, as a real one's would be.
    add(name, text, at = NOON) {
      mkdirSync(dirname(path(name)), { recursive: true });
      appendFileSync(path(name), text);
      utimesSync(path(name), at / 1000, at / 1000);
    },
    read: (more = {}) => readUsage(dir, { projectsDir, now: NOON, ...more }),
  };
}
const dollarsOn = ({ state }, at) =>
  Object.fromEntries(
    Object.entries(state.days[dayOf(at)]?.by ?? {}).map(([id, two]) => [id, two.map((n) => n / UNITS_PER_DOLLAR)]),
  );

test("each reply counts once on its own day, for its session, and a helper's beside it", () => {
  const d = desk();
  d.add(
    "one.jsonl",
    line({ type: "agent-name", agentName: "nav-flicker" }, NOON) + reply("a1", NOON - DAY) + reply("a2", NOON),
  );
  d.add("one/subagents/agent-x.jsonl", reply("a3", NOON));
  d.add("two.jsonl", reply("b1", NOON));
  const it = d.read();
  assert.deepEqual(dollarsOn(it, NOON), { one: [1, 1], two: [1, 0] });
  assert.deepEqual(dollarsOn(it, NOON - DAY), { one: [1, 0] });
  assert.equal(it.state.sessions.one.name, "nav-flicker");
  assert.equal(it.state.days[dayOf(NOON)].hours[12] / UNITS_PER_DOLLAR, 3);
  assert.equal(it.left, 0);
});

test("a resumed session's file repeats what came before it, which counts for the one that made it", () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON - HOUR), NOON - HOUR);
  d.add("again.jsonl", reply("a1", NOON - HOUR) + reply("a2", NOON));
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0], again: [1, 0] });
});

test("only what was added is read the next time, and a line that's half written counts once it's whole", () => {
  const d = desk(),
    [whole] = reply("a2", NOON).split("\n");
  d.add("one.jsonl", reply("a1", NOON) + whole.slice(0, 60));
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] });
  d.add("one.jsonl", `${whole.slice(60)}\n`, NOON + 1000);
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [2, 0] });
  d.add("one.jsonl", reply("a1", NOON) + reply("a3", NOON), NOON + 2000);
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [3, 0] }, "and one it had already doesn't count again");
});

test("stopped after each piece, it ends with the same sums, the newest week first, and says since when they're whole", () => {
  const d = desk(),
    days = [30, 16, 2, 0];
  for (const [i, ago] of days.entries()) d.add(`s${i}.jsonl`, reply(`a${i}`, NOON - ago * DAY), NOON - ago * DAY);
  const seen = [];
  let it;
  do {
    it = d.read({ ms: 0 });
    seen.push([Object.keys(it.state.days).length, it.state.whole <= NOON - 7 * DAY]);
  } while (it.left && seen.length < 20);
  assert.deepEqual(seen, [
    [1, false],
    [2, true],
    [3, true],
    [4, true],
  ]);
  assert.deepEqual(
    Object.keys(it.state.days).sort(),
    days.map((ago) => dayOf(NOON - ago * DAY)),
  );
});

test("one file longer than a piece goes on where it stopped", () => {
  const d = desk();
  const filler = line({ type: "user", message: { content: "x".repeat(1 << 20) } }, NOON);
  d.add("one.jsonl", reply("a1", NOON) + filler.repeat(5) + reply("a2", NOON) + filler.repeat(5) + reply("a3", NOON));
  const first = d.read({ ms: 0 });
  assert.ok(first.left > 0 && first.left < first.all, `${first.left} of ${first.all}`);
  let it = first;
  for (let i = 0; it.left && i < 20; i++) it = d.read({ ms: 0 });
  assert.deepEqual(dollarsOn(it, NOON), { one: [3, 0] });
});

test("a line longer than what's read at once is no end of the file", () => {
  const d = desk();
  d.add("one.jsonl", line({ type: "user", message: { content: "x".repeat(9 << 20) } }, NOON) + reply("a1", NOON));
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] });
});

test("what's older than the log is kept for goes, and so do the ids of days nothing is added to any more", () => {
  const d = desk();
  d.add("old.jsonl", reply("a1", NOON - 85 * DAY), NOON - 85 * DAY);
  d.add("one.jsonl", reply("a2", NOON));
  assert.equal(Object.keys(d.read().state.days).length, 2);
  assert.deepEqual(
    readdirSync(d.dir).filter((name) => name.startsWith("ids-")),
    [`ids-${dayOf(NOON)}.json`],
  );
  const later = d.read({ now: NOON + 8 * DAY });
  assert.deepEqual(Object.keys(later.state.days), [dayOf(NOON)]);
  assert.equal(later.state.sessions.old, undefined);
});

test("a model with no price is said to be there, and counted once there is one", () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON, { model: "claude-next-9" }) + reply("a2", NOON));
  const it = d.read();
  assert.deepEqual(dollarsOn(it, NOON), { one: [1, 0] });
  assert.equal(it.state.days[dayOf(NOON)].unpriced, true);
  const kept = JSON.parse(readFileSync(usageFile(d.dir), "utf8"));
  writeFileSync(usageFile(d.dir), JSON.stringify({ ...kept, priced: "2026-01-01" }));
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] }, "read again from the start, not on top of it");
});

test("counted anew a piece at a time, what it had the last time is no reason to leave a day out", () => {
  const d = desk();
  for (let i = 0; i < 5; i++) d.add(`s${i}.jsonl`, reply(`a${i}`, NOON - i * DAY), NOON - i * DAY);
  d.add("next.jsonl", reply("b1", NOON, { model: "claude-next-9" }));
  d.read();
  writeFileSync(
    usageFile(d.dir),
    JSON.stringify({ ...JSON.parse(readFileSync(usageFile(d.dir), "utf8")), priced: "" }),
  );
  let it;
  for (let i = 0; i < 20 && it?.left !== 0; i++) it = d.read({ ms: 0 });
  assert.equal(it.left, 0);
  for (let i = 0; i < 5; i++) assert.deepEqual(dollarsOn(it, NOON - i * DAY), { [`s${i}`]: [1, 0] });
});

test("a reply written on both sides of midnight counts once", () => {
  const d = desk(),
    midnight = new Date(2026, 11, 6).getTime(),
    [first] = reply("a1", midnight - 1000).split("\n"),
    [second] = reply("a1", midnight + 1000).split("\n");
  d.add("one.jsonl", `${first}\n${second}\n`);
  const it = d.read();
  assert.deepEqual([dollarsOn(it, midnight - DAY), dollarsOn(it, NOON)], [{ one: [1, 0] }, {}]);
});

test("a day that closed with nothing new to read stays closed", () => {
  const d = desk(),
    old = NOON - 7 * DAY;
  d.add("one.jsonl", reply("a1", old), old);
  d.read();
  d.read({ now: NOON + DAY }); // Only the day is another one.
  d.add("again.jsonl", reply("a1", old) + reply("a2", NOON + DAY), NOON + DAY);
  assert.deepEqual(dollarsOn(d.read({ now: NOON + DAY }), old), { one: [1, 0] });
});

test("nothing there, a broken file of its own, and a session that was deleted", () => {
  const d = desk();
  assert.deepEqual([d.read().any, d.read().left], [false, 0]);
  d.add("one.jsonl", reply("a1", NOON));
  d.read();
  writeFileSync(usageFile(d.dir), "{half");
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] });
  rmSync(d.path("one.jsonl"));
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] }, "what it used was still used");
  assert.ok(existsSync(usageFile(d.dir)));
});

test("a session's project is its repo, also from a worktree, one that's gone, and a folder in it", () => {
  const home = tempFolder("projects-");
  mkdirSync(join(home, "shop", ".git"), { recursive: true });
  mkdirSync(join(home, "shop", "src", "cart"), { recursive: true });
  mkdirSync(join(home, "trees", "nav"), { recursive: true });
  writeFileSync(join(home, "trees", "nav", ".git"), `gitdir: ${join(home, "shop", ".git", "worktrees", "nav")}\n`);
  assert.equal(projectOf(join(home, "shop", "src", "cart")), "shop");
  assert.equal(projectOf(join(home, "trees", "nav")), "shop");
  assert.equal(projectOf(join(home, ".herdr", "worktrees", "billing", "gone")), "billing");
  assert.equal(projectOf("C:\\Users\\sam\\.herdr\\worktrees\\billing\\gone"), "billing");
});

test("a new price leaves the days whose chats Claude Code has deleted as they were counted", () => {
  const d = desk();
  d.add("old.jsonl", reply("a1", NOON - 40 * DAY), NOON - 40 * DAY);
  d.add("new.jsonl", reply("b1", NOON) + reply("b2", NOON, { model: "claude-next" }));
  d.read();
  rmSync(d.path("old.jsonl"));
  writeFileSync(
    usageFile(d.dir),
    JSON.stringify({ ...JSON.parse(readFileSync(usageFile(d.dir), "utf8")), priced: "2026-01-01" }),
  );
  const it = d.read();
  assert.deepEqual(dollarsOn(it, NOON - 40 * DAY), { old: [1, 0] });
  assert.equal(it.state.sessions.old.cwd, "/code/shop");
  assert.deepEqual(dollarsOn(it, NOON), { new: [1, 0] }, "and one still there is counted anew, once");
});
