// Tests for when-away, on a clock of their own. Run: node --test bin/when-away.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { DAY_MS, isDue, runWhenAway } from "./when-away.mjs";

const MINUTE = 60_000;
// `touched` is when somebody last touched the computer. Only waiting moves the clock.
function computer(t, touched = 0) {
  const dir = tempFolder("when-away-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const start = 1e12,
    c = {
      start,
      now: start,
      touched: start + touched,
      ran: [],
      waiting: path.join(dir, "waiting"),
      autopilot: path.join(dir, "autopilot"),
    };
  c.job = (name, due = start, more = {}) => ({
    due: () => due,
    run: ({ isLate }) => {
      c.ran.push([name, (c.now - start) / MINUTE, isLate]);
      due = c.now + DAY_MS;
    },
    ...more,
  });
  c.go = (jobs, options) =>
    runWhenAway(jobs, {
      waiting: c.waiting,
      autopilot: c.autopilot,
      clock: () => c.now,
      idle: async () => c.now - c.touched,
      rest: async (ms) => {
        await new Promise((done) => setTimeout(done, 1));
        c.now += ms;
      },
      ...options,
    });
  return c;
}

test("jobs wait for ten minutes with nobody there, and run one after the other", async (t) => {
  const c = computer(t, -4 * MINUTE),
    later = c.job("not due", c.start + DAY_MS);
  await c.go([
    c.job("pack"),
    later,
    c.job("send", c.start - DAY_MS),
    c.job("nothing to do", c.start, { skip: () => true }),
  ]);
  assert.deepEqual(c.ran, [
    ["pack", 6, false],
    ["send", 6, false],
  ]);
  assert.equal(fs.existsSync(c.waiting), false);
});

test("with somebody there it gives up after two hours, and only a job two days late runs anyway", async (t) => {
  const c = computer(t);
  await c.go([c.job("new"), c.job("late", c.start - 2 * DAY_MS)], { idle: async () => 0 });
  assert.deepEqual(c.ran, [["late", 0, true]]);
  const took = (c.now - c.start) / MINUTE;
  assert.ok(took >= 120 && took < 131, `${took}`);
});

test("autopilot counts as away, and a computer that can't say how long doesn't", async (t) => {
  const c = computer(t),
    idle = async () => null;
  await c.go([c.job("pack")], { idle });
  assert.deepEqual(c.ran, []);
  fs.writeFileSync(c.autopilot, "1");
  await c.go([c.job("pack")], { idle });
  assert.equal(c.ran.length, 1);
});

test("idle-only work waits even on autopilot or overdue, and notices input between batches", async (t) => {
  const c = computer(t);
  fs.writeFileSync(c.autopilot, "1");
  const job = c.job("photos", 0, { idleOnly: true });
  await c.go([job, c.job("send")], { idle: async () => null });
  assert.deepEqual(c.ran, [["send", 0, false]]);
  c.touched = c.now - 11 * MINUTE;
  let stopped;
  await c.go([
    {
      idleOnly: true,
      due: () => (stopped === undefined ? 0 : Infinity),
      async run({ stop }) {
        c.touched = c.now;
        stopped = await stop();
      },
    },
  ]);
  assert.equal(stopped, true);
});

test("a job that can stop is told when they're back, and goes on once they've left again", async (t) => {
  const c = computer(t, -60 * MINUTE),
    ends = [];
  let due = c.start;
  const job = {
    stops: true,
    due: () => due,
    run: async ({ stop }) => {
      if (!ends.length) {
        c.touched = c.now;
        while (!stop()) await new Promise((done) => setTimeout(done, 1));
      } else due = Infinity;
      ends.push(c.now - c.touched);
    },
  };
  await c.go([job]);
  assert.equal(ends.length, 2);
  assert.ok(ends[0] < 10 * MINUTE && ends[1] >= 10 * MINUTE, `${ends}`);
});

test("one that fails doesn't hold up the others, and isn't tried over and over", async (t) => {
  const c = computer(t, -60 * MINUTE);
  let tries = 0;
  const bad = { due: () => 0, run: () => Promise.reject(new Error(`no ${++tries}`)) };
  await c.go([bad, c.job("send")]);
  assert.deepEqual([tries, c.ran.length], [1, 1]);
});

test("one that can't say whether it's due or has work doesn't hold up the others", async (t) => {
  const c = computer(t, -60 * MINUTE),
    no = () => {
      throw new Error("no");
    };
  const bad = { due: no, run: no },
    broken = c.job("broken", c.start, { skip: no });
  assert.equal(isDue([bad], { waiting: c.waiting, now: c.start }), false);
  await c.go([bad, broken, c.job("send")]);
  assert.deepEqual(
    c.ran.map(([name]) => name),
    ["send"],
  );
});

test("one that has to run again lets the others go first", async (t) => {
  const c = computer(t, -60 * MINUTE);
  let left = 3;
  const pack = { due: () => (left ? c.start : Infinity), run: () => void c.ran.push([`pack ${left--}`]) };
  await c.go([pack, c.job("send")]);
  assert.deepEqual(
    c.ran.map(([name]) => name),
    ["pack 3", "send", "pack 2", "pack 1"],
  );
});

test("a turn's end starts one waiter at a time, and another once that one was killed", (t) => {
  const c = computer(t),
    ask = (jobs, after) => isDue(jobs, { waiting: c.waiting, now: c.start + after });
  assert.equal(ask([c.job("later", c.start + DAY_MS)], 0), false);
  const jobs = [c.job("pack")];
  assert.deepEqual([ask(jobs, 0), ask(jobs, 5 * MINUTE), ask(jobs, 20 * MINUTE)], [true, false, true]);
});
