import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMod } from "../../test/fake-host.mjs";

const { Progress, QUIET_MS } = await loadMod("tc-side/progress.js");

const T = 1_798_000_000_000,
  agent = (more = {}, labels = {}) => ({
    address: "t1",
    status: "working",
    turn: 3,
    report: { msg: "Running the tests" },
    labels: { ctx: "40% 161K/400K", ...labels },
    ...more,
  });

test("one that gets nowhere for a while says so, and stops once it does", () => {
  const it = new Progress(new Map());
  it.look([agent()], T);
  assert.equal(it.look([agent()], T + QUIET_MS - 1), false);
  assert.equal(it.says("t1", T + QUIET_MS - 1), "");
  assert.equal(it.look([agent()], T + QUIET_MS), true);
  assert.equal(it.look([agent()], T + QUIET_MS + 60_000), false, "its next minute waits for the half minute");
  assert.equal(it.says("t1", T + QUIET_MS), "Quiet 20m");
  assert.equal(it.look([agent({}, { ctx: "41% 164K/400K" })], T + QUIET_MS + 1000), true);
  assert.equal(it.says("t1", T + QUIET_MS + 1000), "");
});

test("a new message, a turn or a step is progress too", () => {
  for (const next of [
    agent({ report: { msg: "Fixing one" } }),
    agent({ turn: 4 }),
    agent({}, { "tc.step": "review" }),
  ]) {
    const it = new Progress(new Map());
    it.look([agent()], T);
    it.look([next], T + QUIET_MS - 1);
    assert.equal(it.says("t1", T + QUIET_MS), "");
  }
});

test("a spinner's title or a tick of the clock is none", () => {
  const it = new Progress(new Map());
  it.look([agent({ title: "⠋ one-edge" })], T);
  it.look([agent({ title: "⠙ one-edge", status_ms: T })], T + 1000);
  assert.equal(it.says("t1", T + QUIET_MS), "Quiet 20m");
});

test("one at rest, one that waits for you, and one that never says how far it is are left out", () => {
  const it = new Progress(new Map());
  for (const other of [agent({ status: "idle" }), agent({ status: "blocked" }), agent({ labels: {} })]) {
    it.look([other], T);
    it.look([other], T + 2 * QUIET_MS);
    assert.equal(it.says("t1", T + 2 * QUIET_MS), "");
  }
});

test("a rest starts the count again", () => {
  const it = new Progress(new Map());
  it.look([agent()], T);
  it.look([agent({ status: "idle" })], T + 1000);
  it.look([agent()], T + QUIET_MS);
  assert.equal(it.says("t1", T + QUIET_MS + 1000), "");
});

test("a wait on a command isn't quiet, not even as it ends, and neither is one with a helper at work inside it", () => {
  const it = new Progress(new Map()),
    shell = { b1: { app: "claude-code", state: "working", title: "Watch CI" } },
    waits = agent({ report: { app: "claude-code", state: "done", msg: "Waiting for CI" }, records: shell });
  it.look([waits], T);
  it.look([waits], T + 2 * QUIET_MS);
  assert.equal(it.says("t1", T + 2 * QUIET_MS), "");
  it.look([agent()], T + 2 * QUIET_MS + 1000);
  assert.equal(it.says("t1", T + 2 * QUIET_MS + 1000), "");

  // Its record stays the same all the while it works.
  const helped = agent({ records: { a1: { app: "claude-code", state: "working", title: "Review" } } });
  it.look([helped], T);
  it.look([helped], T + 2 * QUIET_MS);
  assert.equal(it.says("t1", T + 2 * QUIET_MS), "");
});
