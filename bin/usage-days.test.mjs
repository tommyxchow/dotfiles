// Tests for usage-days.mjs, which reads what each session used by the day. Run: node --test bin/usage-days.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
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
import { BRIEF, UNITS_PER_DOLLAR } from "./token-spend.mjs";
import { projectOf, readUsage, saveWhole, usageFile } from "./usage-days.mjs";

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

test("a session is a worker by how its first message ends, also one that was counted before that was kept", () => {
  const d = desk(),
    asked = (content) => line({ type: "user", message: { content } }, NOON);
  d.add("one.jsonl", asked(`Fix the cart.\n\n${BRIEF}.`) + reply("a", NOON));
  d.add("two.jsonl", asked("Fix the cart.") + asked(`What does "${BRIEF}" do?`) + reply("b", NOON));
  d.add("three.jsonl", reply("c", NOON));
  const workers = ({ state }) => ["one", "two", "three"].map((id) => state.sessions[id].worker);
  assert.deepEqual(workers(d.read()), [true, false, undefined]);
  const file = usageFile(d.dir),
    saved = JSON.parse(readFileSync(file, "utf8"));
  for (const one of Object.values(saved.sessions)) delete one.worker;
  writeFileSync(file, JSON.stringify(saved));
  assert.deepEqual(workers(d.read()), [true, false, undefined]);
  assert.equal(
    JSON.parse(readFileSync(file, "utf8")).sessions.one.worker,
    true,
    "and it's kept, so no file is opened again",
  );
  d.add("three.jsonl", asked(BRIEF));
  assert.deepEqual(workers(d.read()), [true, false, true]);
});

test("the split follows each answer's model and effort, including helpers and unpriced replies", () => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON).replaceAll('"message":', '"effort":"high","message":') + reply("b", NOON));
  d.add("one/subagents/agent-x.jsonl", reply("c", NOON, { model: "claude-sonnet-5-6" }));
  d.add("two.jsonl", reply("d", NOON, { model: null, output_tokens: 12 }));
  const { hours, models } = d.read().state.days[dayOf(NOON)];
  const rows = Object.values(models);
  assert.deepEqual(
    rows.map(({ model, effort, calls, tokens, units }) => [model, effort, calls, tokens, units]).sort(),
    [
      ["claude-opus-5-5", "high", 1, 50000, UNITS_PER_DOLLAR],
      ["claude-opus-5-5", null, 1, 50000, UNITS_PER_DOLLAR],
      ["claude-sonnet-5-6", null, 1, 50000, UNITS_PER_DOLLAR / 2],
      [null, null, 1, 12, null],
    ].sort(),
  );
  assert.equal(
    rows.reduce((n, r) => n + r.units, 0),
    hours[12],
  );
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
  d.add("one.jsonl", reply("back", NOON - 10 * DAY) + reply("a2", NOON));
  assert.equal(Object.keys(d.read().state.days).length, 3);
  assert.deepEqual(
    readdirSync(d.dir).filter((name) => name.startsWith("ids-")),
    [`ids-${dayOf(NOON)}.json`],
  );
  const at = NOON + 8 * DAY;
  d.add("later.jsonl", reply("a3", at), at);
  const later = d.read({ now: at });
  assert.deepEqual(Object.keys(later.state.days).sort(), [dayOf(NOON - 10 * DAY), dayOf(NOON), dayOf(at)]);
  assert.equal(later.state.sessions.old, undefined);
});

test("a clock 100 days ahead cannot erase usage or close days without new data", () => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON));
  const { state } = d.read();
  const future = d.read({ now: NOON + 100 * DAY });
  assert.deepEqual(future.state.days, state.days);
  assert.equal(future.state.closed, state.closed);
  d.add("one.jsonl", reply("b", NOON + DAY), NOON + DAY);
  const next = d.read({ now: NOON + DAY });
  assert.deepEqual(dollarsOn(next, NOON), { one: [1, 0] });
  assert.deepEqual(dollarsOn(next, NOON + DAY), { one: [1, 0] });
});

test("a far-future reply cannot expire saved days or stop the next real answer", () => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON));
  const before = d.read().state;
  d.add("one.jsonl", reply("b", NOON + 100 * DAY));
  const after = d.read().state;
  assert.deepEqual(after.days[dayOf(NOON)], before.days[dayOf(NOON)]);
  assert.equal(after.closed, before.closed);
  d.add("one.jsonl", reply("c", NOON + DAY), NOON + DAY);
  const next = d.read({ now: NOON + DAY });
  for (const at of [NOON, NOON + DAY, NOON + 100 * DAY]) assert.deepEqual(dollarsOn(next, at), { one: [1, 0] });
});

test("only a gap over two weeks delays retirement, and the first day back is kept", () => {
  for (const gap of [14, 15, 21]) {
    const d = desk(),
      back = NOON + gap * DAY;
    d.add("one.jsonl", reply("a", NOON));
    const before = d.read().state;
    d.add("one.jsonl", reply("b", back), back);
    const next = d.read({ now: back });
    assert.deepEqual(next.state.days[dayOf(NOON)], before.days[dayOf(NOON)]);
    assert.deepEqual(dollarsOn(next, back), { one: [1, 0] });
    assert.equal(next.state.closed, gap === 14 ? dayOf(back - 8 * DAY) : before.closed);
    d.add("one.jsonl", reply("c", back + DAY), back + DAY);
    const again = d.read({ now: back + DAY });
    assert.equal(again.state.closed, dayOf(back - 7 * DAY));
    for (const at of [NOON, back, back + DAY]) assert.deepEqual(dollarsOn(again, at), { one: [1, 0] });
  }
});

test("a model with no price is flagged and a new price table cannot double the day", () => {
  const d = desk();
  d.add("one.jsonl", reply("a1", NOON, { model: "claude-next-9" }) + reply("a2", NOON));
  const it = d.read();
  assert.deepEqual(dollarsOn(it, NOON), { one: [1, 0] });
  assert.equal(it.state.days[dayOf(NOON)].unpriced, true);
  const kept = JSON.parse(readFileSync(usageFile(d.dir), "utf8"));
  writeFileSync(usageFile(d.dir), JSON.stringify({ ...kept, priced: "2026-01-01" }));
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] });
});

test("a price change during incremental counting leaves every saved day intact", () => {
  const d = desk();
  for (let i = 0; i < 5; i++) d.add(`s${i}.jsonl`, reply(`a${i}`, NOON - i * DAY), NOON - i * DAY);
  d.add("next.jsonl", reply("b1", NOON, { model: "claude-next-9" }));
  d.read();
  writeFileSync(
    usageFile(d.dir),
    JSON.stringify({ ...JSON.parse(readFileSync(usageFile(d.dir), "utf8")), priced: "" }),
  );
  for (let i = 0; i < 5; i++) d.add(`s${i}.jsonl`, reply(`new${i}`, NOON - i * DAY));
  let it;
  for (let i = 0; i < 20 && it?.left !== 0; i++) it = d.read({ ms: 0 });
  assert.equal(it.left, 0);
  for (let i = 0; i < 5; i++) assert.deepEqual(dollarsOn(it, NOON - i * DAY), { [`s${i}`]: [2, 0] });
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

function changeZone(t, zone) {
  const before = process.env.TZ;
  t.after(() => {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  });
  process.env.TZ = zone;
}

test("travelling west cannot reopen a day whose ids were retired", (t) => {
  changeZone(t, "America/New_York");
  const d = desk(),
    now = Date.parse("2026-12-06T06:00:00Z"),
    old = Date.parse("2026-11-28T17:00:00Z");
  d.add("one.jsonl", reply("a", old), old);
  d.add("new.jsonl", reply("b", now), now);
  const { closed } = d.read({ now }).state;
  assert.equal(closed, dayOf(old));
  process.env.TZ = "America/Los_Angeles";
  d.read({ now });
  d.add("again.jsonl", reply("a", old), now);
  const next = d.read({ now });
  assert.deepEqual(dollarsOn(next, old), { one: [1, 0] });
  assert.equal(next.state.closed, closed);
});

test("a resumed reply on the last closed day cannot move into the first open day after flying east", (t) => {
  changeZone(t, "America/Los_Angeles");
  const d = desk(),
    at = Date.parse("2026-12-01T06:00:00Z"),
    now = at + 8 * DAY;
  d.add("one.jsonl", reply("a", at) + reply("b", now), now);
  const { days, closed } = d.read({ now }).state;
  assert.equal(closed, dayOf(at));
  process.env.TZ = "America/New_York";
  d.add("again.jsonl", reply("a", at), now);
  assert.deepEqual(d.read({ now }).state.days, days);
});

test("a day closed by an older writer stays closed even if the newest chat is older", () => {
  const d = desk(),
    old = NOON - 7 * DAY;
  d.add("one.jsonl", reply("a1", old), old);
  const { state } = d.read();
  writeFileSync(usageFile(d.dir), JSON.stringify({ ...state, closed: dayOf(old), pending: {} }));
  rmSync(join(d.dir, `ids-${dayOf(old)}.json`));
  d.read({ now: NOON + DAY });
  d.add("again.jsonl", reply("a1", old) + reply("a2", NOON + DAY), NOON + DAY);
  assert.deepEqual(dollarsOn(d.read({ now: NOON + DAY }), old), { one: [1, 0] });
});

test("nothing there, and a session that was deleted", () => {
  const d = desk();
  assert.deepEqual([d.read().any, d.read().left], [false, 0]);
  d.add("one.jsonl", reply("a1", NOON));
  d.read();
  rmSync(d.path("one.jsonl"));
  assert.equal(d.read().any, true);
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] }, "what it used was still used");
  assert.ok(existsSync(usageFile(d.dir)));
});

test("a damaged or newer snapshot cannot be replaced by a partial count", () => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON));
  d.read();
  const ids = join(d.dir, `ids-${dayOf(NOON)}.json`),
    before = readFileSync(ids, "utf8");
  for (const text of ["{half", '{"v":2}', '{"v":1}', '{"v":1,"days":[],"files":{},"sessions":{}}']) {
    writeFileSync(usageFile(d.dir), text);
    assert.throws(() => d.read());
    assert.equal(readFileSync(usageFile(d.dir), "utf8"), text);
    assert.equal(readFileSync(ids, "utf8"), before);
  }
});

test("a malformed reply can't poison other models or take the id of a complete reply", () => {
  const d = desk();
  d.add(
    "one.jsonl",
    reply("a", NOON, { output_tokens: "broken" }) + reply("a", NOON) + reply("b", NOON, { output_tokens: -1 }),
  );
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] });
});

test("a writer waking after its lock expired leaves the other writer's days and ids alone", () => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON));
  d.read();
  d.add("one.jsonl", reply("b", NOON));
  let calls = 0;
  const sleeping = d.read({
    clock() {
      if (++calls === 2) {
        d.add("two.jsonl", reply("c", NOON - DAY));
        d.read();
      }
      return NOON;
    },
  });
  const next = d.read();
  assert.deepEqual(dollarsOn(next, NOON - DAY), { two: [1, 0] });
  assert.deepEqual(dollarsOn(next, NOON), { one: [2, 0] });
  assert.equal(sleeping, null);
});

test("a writer overtaken during the flush cannot replace a newer day or its ids", (t) => {
  const d = desk(),
    file = usageFile(d.dir),
    write = fs.writeFileSync;
  d.add("one.jsonl", reply("a", NOON));
  d.read();
  d.add("one.jsonl", reply("b", NOON));
  let newer;
  t.mock.method(fs, "writeFileSync", (target, text, options) => {
    write(target, text, options);
    if (target !== `${file}.${process.pid}` || newer) return;
    d.add("two.jsonl", reply("c", NOON - DAY));
    execFileSync(process.execPath, [
      "--input-type=module",
      "-e",
      `const {readUsage} = await import(process.argv[2]);
       readUsage(process.argv[1], { projectsDir: process.argv[3], now: Number(process.argv[4]) });`,
      d.dir,
      new URL("./usage-days.mjs", import.meta.url).href,
      d.projectsDir,
      String(NOON),
    ]);
    newer = readFileSync(file, "utf8");
  });
  const stale = d.read();
  assert.ok(newer);
  assert.deepEqual(dollarsOn(d.read(), NOON - DAY), { two: [1, 0] });
  assert.equal(stale, null);
  assert.equal(readFileSync(file, "utf8"), newer);
  assert.equal(existsSync(`${file}.${process.pid}`), false);
});

test("both the usage snapshot and its ids are flushed before replacement", (t) => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON));
  const writes = t.mock.method(fs, "writeFileSync");
  d.read();
  for (const file of [usageFile(d.dir), join(d.dir, `ids-${dayOf(NOON)}.json`)]) {
    const write = writes.mock.calls.find(({ arguments: [path] }) => path === `${file}.${process.pid}`);
    assert.equal(write?.arguments[2]?.flush, true, file);
  }
});

test("another writer's snapshot wins while a busy file waits to be replaced", (t) => {
  const file = usageFile(desk().dir);
  assert.equal(saveWhole(file, "first"), true);
  const rename = fs.renameSync;
  t.mock.method(fs, "renameSync", (from, to) => {
    if (to !== file || readFileSync(file, "utf8") !== "first") return rename(from, to);
    writeFileSync(file, "newer");
    throw Object.assign(new Error("open for reading"), { code: "EPERM" });
  });
  assert.equal(
    saveWhole(file, "older", () => readFileSync(file, "utf8") === "first"),
    null,
  );
  assert.equal(readFileSync(file, "utf8"), "newer");
  assert.ok(!existsSync(`${file}.${process.pid}`));
});

test("an interrupted snapshot leaves the previous day, cursor and ids usable together", (t) => {
  const d = desk(),
    rename = fs.renameSync;
  d.add("one.jsonl", reply("a", NOON));
  d.read();
  const saved = () =>
      [usageFile(d.dir), join(d.dir, `ids-${dayOf(NOON)}.json`)].map((file) => readFileSync(file, "utf8")),
    before = saved();
  d.add("one.jsonl", reply("b", NOON));
  const fail = t.mock.method(fs, "renameSync", (from, to) => {
    if (to === usageFile(d.dir)) throw new Error("interrupted");
    rename(from, to);
  });
  d.read();
  fail.mock.restore();
  assert.deepEqual(saved(), before);
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [2, 0] });
});

test("a crash between the snapshot and the ids cannot double a resumed answer", (t) => {
  const d = desk(),
    rename = fs.renameSync;
  d.add("one.jsonl", reply("a", NOON));
  const crash = t.mock.method(fs, "renameSync", (from, to) => {
    if (to.endsWith(`ids-${dayOf(NOON)}.json`)) throw new Error("interrupted");
    rename(from, to);
  });
  d.read();
  crash.mock.restore();
  d.add("again.jsonl", reply("a", NOON) + reply("b", NOON));
  const next = d.read();
  assert.deepEqual(dollarsOn(next, NOON), { one: [1, 0], again: [1, 0] });
  assert.equal(Object.values(next.state.days[dayOf(NOON)].models).length, 2);
});

test("a price change with fewer chats cannot discard a recent day or its split", () => {
  const d = desk();
  d.add("one.jsonl", reply("a", NOON) + reply("b", NOON, { model: null }));
  const { state } = d.read();
  writeFileSync(usageFile(d.dir), JSON.stringify({ ...state, priced: "earlier" }));
  rmSync(d.path("one.jsonl"));
  d.add("two.jsonl", reply("c", NOON));
  const next = d.read({ ms: 0 });
  assert.deepEqual(dollarsOn(next, NOON), { one: [1, 0], two: [1, 0] });
  assert.equal(Object.values(next.state.days[dayOf(NOON)].models).length, 3);
});

function openCodeDesk(t) {
  const d = desk(),
    openCodeDb = join(dirname(d.dir), "opencode.db"),
    db = new DatabaseSync(openCodeDb);
  t.after(() => db.close());
  db.exec(`CREATE TABLE session_v2(id TEXT, directory TEXT);
    CREATE TABLE session_message(session_id TEXT, seq INTEGER PRIMARY KEY, type TEXT, time_created INTEGER, data TEXT);
    INSERT INTO session_v2 VALUES ('ses_a','/.herdr/worktrees/shop/nav')`);
  const put = db.prepare("INSERT OR REPLACE INTO session_message VALUES ('ses_a', ?, 'assistant', ?, ?)");
  return {
    ...d,
    read: (options) => d.read({ openCodeDb, ...options }),
    say(seq, at, output, variant = "high", id = "gpt-6.3-astra") {
      put.run(seq, at, JSON.stringify({ model: { id, variant }, tokens: { output } }));
    },
  };
}

test("an OpenCode answer stays in its original row as effort, zone and token count change", (t) => {
  changeZone(t, "America/Los_Angeles");
  const d = openCodeDesk(t),
    at = Date.parse("2026-12-06T06:00:00Z"),
    original = dayOf(at);
  d.say(1, at, 7);
  d.read({ now: at });
  process.env.TZ = "America/New_York";
  assert.notEqual(dayOf(at), original);
  const totals = () =>
    Object.entries(d.read({ now: at }).state.days).flatMap(([date, day]) =>
      Object.values(day.models).map((r) => [date, r.effort, r.calls, r.tokens]),
    );
  assert.deepEqual(totals(), [[original, "high", 1, 7]]);
  d.say(1, at, 11, "medium");
  d.say(2, at, 3, "medium");
  assert.deepEqual(totals(), [
    [original, "high", 1, 11],
    [dayOf(at), "medium", 1, 3],
  ]);
  d.say(2, at, 4, "low");
  assert.deepEqual(totals(), [
    [original, "high", 1, 11],
    [dayOf(at), "medium", 1, 4],
  ]);
});

test("mixed restarts, crashes, old writes and travel never shrink or double a saved day", (t) => {
  changeZone(t, "America/Los_Angeles");
  const d = openCodeDesk(t),
    file = usageFile(d.dir),
    saved = () => JSON.parse(readFileSync(file, "utf8")),
    expected = {},
    replies = [],
    start = Date.parse("2026-12-01T06:00:00Z");
  let seed = 965;
  const pick = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
  for (let step = 0; step < 84; step++) {
    const action = pick(7),
      at = start + Math.floor(step / 4) * DAY,
      date = dayOf(at),
      today = (expected[date] ??= { dollars: 0, calls: 0, tokens: 0 }),
      add = () => {
        const line = reply(`r${replies.length}`, at);
        replies.push(line);
        d.add("one.jsonl", line, at);
        today.dollars++;
      };
    add();
    d.say(step, at, step + 1);
    today.calls++;
    today.tokens += step + 1;
    if (action === 0 || action === 1) {
      const rename = fs.renameSync;
      const crash = t.mock.method(fs, "renameSync", (from, to) => {
        if ((to === file) === (action === 0)) throw new Error("interrupted");
        rename(from, to);
      });
      d.read({ now: at });
      crash.mock.restore();
    } else if (action === 2) {
      let ticks = 0;
      d.read({
        now: at,
        clock() {
          if (++ticks === 2) {
            add();
            d.read({ now: at });
          }
          return at;
        },
      });
    } else if (action === 3) {
      d.read({ now: at + (pick(2) ? 100 : -100) * DAY });
    } else if (action === 4) {
      d.read({ now: at });
      process.env.TZ = process.env.TZ === "America/New_York" ? "America/Los_Angeles" : "America/New_York";
    } else if (action === 5) {
      d.read({ now: at });
      // The v1 writer adds dollars without a model and drops sessions with no Claude calls.
      const state = saved(),
        day = state.days[date];
      day.hours[new Date(at).getHours()] += UNITS_PER_DOLLAR;
      day.by.old ??= [0, 0];
      day.by.old[0] += UNITS_PER_DOLLAR;
      delete state.sessions.ses_a;
      writeFileSync(file, JSON.stringify(state));
      rmSync(join(d.dir, `ids-${state.closed}.json`), { force: true });
      today.dollars++;
    }
    d.add("resume.jsonl", replies.slice(pick(replies.length)).join(""), at);
    d.read({ now: at });
    const actual = {};
    for (const [key, day] of Object.entries(saved().days)) {
      const rows = Object.values(day.models).filter((r) => r.id === "ses_a");
      const dollars = sum(day.hours) / UNITS_PER_DOLLAR;
      assert.equal(sum(Object.values(day.by).flat()), dollars * UNITS_PER_DOLLAR);
      actual[key] = { dollars, calls: sum(rows.map((r) => r.calls)), tokens: sum(rows.map((r) => r.tokens)) };
    }
    assert.deepEqual(actual, expected, `step ${step}, action ${action}`);
  }
});

test("OpenCode keeps the provider in a model name with a slash", (t) => {
  const d = openCodeDesk(t);
  d.say(1, NOON, 7, "medium", "provider/example-1");
  d.read();
  const day = JSON.parse(readFileSync(usageFile(d.dir), "utf8")).days[dayOf(NOON)];
  assert.equal(Object.values(day.models)[0].model, "provider/example-1");
});

test("an unchanged OpenCode answer restores the project an older writer dropped", (t) => {
  const d = openCodeDesk(t);
  d.say(1, NOON, 7);
  const { state } = d.read();
  writeFileSync(usageFile(d.dir), JSON.stringify({ ...state, sessions: {} }));
  const next = d.read();
  assert.equal(next.state.sessions.ses_a?.project, "shop");
  assert.equal(JSON.parse(readFileSync(usageFile(d.dir), "utf8")).sessions.ses_a.project, "shop");
  assert.deepEqual(next.state.days, state.days);
});

test("OpenCode helpers, effort switches and missing models survive shorter input without changing Claude dollars", () => {
  const d = desk(),
    openCodeDb = join(dirname(d.dir), "opencode.db"),
    db = new DatabaseSync(openCodeDb);
  db.exec(`CREATE TABLE session_v2(id TEXT, directory TEXT, parent_id TEXT);
    CREATE TABLE session_message(session_id TEXT, seq INTEGER, type TEXT, time_created INTEGER, data TEXT);
    INSERT INTO session_v2 VALUES ('ses_a','/.herdr/worktrees/shop/nav',NULL),('ses_b','/.herdr/worktrees/shop/nav','ses_a')`);
  const say = db.prepare("INSERT INTO session_message VALUES (?, ?, 'assistant', ?, ?)");
  for (const [i, model] of [
    { id: "gpt-6.3-astra", variant: "high" },
    { id: "gpt-6.3-astra", variant: "medium" },
    { id: "helper" },
    null,
  ].entries())
    say.run(
      i < 2 ? "ses_a" : "ses_b",
      i,
      NOON,
      JSON.stringify({
        model,
        tokens: { input: 5, output: 3, reasoning: 2, cache: { read: 7, write: 1 } },
        text: "private words",
      }),
    );
  db.close();
  const rows = () => Object.values(d.read({ openCodeDb }).state.days[dayOf(NOON)].models);
  assert.deepEqual(
    rows()
      .map((r) => [r.model, r.effort, r.tokens, r.calls, r.units])
      .sort(),
    [
      ["gpt-6.3-astra", "high", 18, 1, null],
      ["gpt-6.3-astra", "medium", 18, 1, null],
      ["helper", null, 18, 1, null],
      [null, null, 18, 1, null],
    ].sort(),
  );
  assert.equal(rows().length, 4);
  const again = new DatabaseSync(openCodeDb);
  again.exec("DELETE FROM session_message WHERE seq=0");
  again
    .prepare("INSERT INTO session_message VALUES ('ses_a', 4, 'assistant', ?, ?)")
    .run(NOON, JSON.stringify({ model: { id: "gpt-6.3-astra", variant: "high" }, tokens: { output: 2 } }));
  again.close();
  assert.equal(rows().find((r) => r.effort === "high").tokens, 20);
  const stream = new DatabaseSync(openCodeDb);
  stream.exec("UPDATE session_message SET data=json_set(data,'$.tokens.output',5) WHERE seq=4");
  stream.close();
  const high = rows().find((r) => r.effort === "high");
  assert.deepEqual([high.calls, high.tokens], [2, 23]);
  rmSync(openCodeDb);
  d.add("one.jsonl", reply("a", NOON));
  assert.equal(rows().length, 5);
  assert.deepEqual(dollarsOn(d.read(), NOON), { one: [1, 0] });
  assert.doesNotMatch(readFileSync(usageFile(d.dir), "utf8"), /private words/);
  assert.ok(!existsSync(openCodeDb));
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

test("a test run's own repo in the temp folder is no project, its usage counts, and a copy of a real repo there is that repo's", () => {
  const d = desk(),
    home = tempFolder("throwaways-"),
    temp = [join(home, "Temp")],
    from = (folder, id) => {
      const cwd = join(home, folder);
      mkdirSync(join(cwd, ".git"), { recursive: true });
      d.add(`${id}.jsonl`, reply(id, NOON).replaceAll('"/code/shop"', JSON.stringify(cwd)));
    },
    projects = (state) => Object.fromEntries(Object.entries(state.sessions).map(([id, one]) => [id, one.project]));
  from("code/shop", "real");
  from("Temp/run/shop", "copy");
  from("Temp/run/base-confetti-1", "thrown");
  from("Temporary/billing", "beside");
  // As they were counted before.
  assert.equal(projects(d.read({ temp: [] }).state).thrown, "base-confetti-1");
  const { state } = d.read({ temp });
  assert.deepEqual(projects(state), { real: "shop", copy: "shop", thrown: "", beside: "billing" });
  assert.deepEqual(dollarsOn({ state }, NOON).thrown, [1, 0]);
  assert.equal(projects(JSON.parse(readFileSync(usageFile(d.dir), "utf8"))).thrown, "", "and it's kept that way");
});

test("a copy in the temp folder that's read before its repo gets its name back, and a worktree there is its repo's", () => {
  const d = desk(),
    home = tempFolder("copies-"),
    temp = [join(home, "Temp")],
    add = (cwd, id) => d.add(`${id}.jsonl`, reply(id, NOON).replaceAll('"/code/shop"', JSON.stringify(cwd))),
    projects = ({ state }) => Object.fromEntries(Object.entries(state.sessions).map(([id, one]) => [id, one.project]));
  for (const folder of ["Temp/run/shop/.git", "code/shop/.git", "code/billing/.git", "Temp/nav"])
    mkdirSync(join(home, folder), { recursive: true });
  writeFileSync(join(home, "Temp/nav/.git"), `gitdir: ${join(home, "code/billing/.git/worktrees/nav")}\n`);
  add(join(home, "Temp/run/shop"), "copy");
  add(join(home, "Temp/nav"), "tree");
  assert.deepEqual(projects(d.read({ temp })), { copy: "", tree: "billing" });
  rmSync(join(home, "Temp/nav"), { recursive: true });
  add(join(home, "code/shop"), "real");
  assert.deepEqual(projects(d.read({ temp })), { copy: "shop", tree: "billing", real: "shop" });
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
  assert.deepEqual(dollarsOn(it, NOON), { new: [1, 0] }, "and one still there counts once");
});
