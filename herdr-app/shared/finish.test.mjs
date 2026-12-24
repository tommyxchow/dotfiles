import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, style } from "../test/fake-host.mjs";

const { Finishes, leftOn } = await import("./finish.js");
const { isDark } = await import("./look.js");

// Timers that run when the test says so.
function clock() {
  const waits = [];
  return {
    cx: { notify() {}, timer: { after: (ms, then) => waits.push({ ms, then }) } },
    pass(ms) {
      for (const one of waits.splice(0))
        if (one.ms <= ms) one.then(this.cx);
        else waits.push({ ...one, ms: one.ms - ms });
    },
  };
}

test("a turn that ends in front of you plays once, and stops", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "working", time.cx, false);
  assert.equal(it.at("t1"), null);
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), "before");
  time.pass(100);
  assert.equal(it.at("t1"), "after");
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), "after");
  time.pass(5000);
  assert.equal(it.at("t1"), null);
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), null, "once");
  assert.equal(it.checks("t1"), true, "and leaves its check");
  it.see("t1", "idle", time.cx, false);
  assert.equal(it.checks("t1"), false, "until you've opened it");
});

test("one you open while the list is folded away has no light or check left", () => {
  for (const missed of [true, false]) {
    const it = new Finishes(),
      time = clock();
    it.see("t1", "working", time.cx, missed);
    it.see("t1", "done", time.cx, missed);
    it.folds(new Map([["t1", "done"]]));
    assert.equal(it.checks("t1"), true);
    it.folds(new Map([["t1", "idle"]]));
    assert.deepEqual([it.checks("t1"), it.at("t1")], [false, null]);
  }
});

test("one that ends while Herdr isn't in front keeps a light, however long, until you've looked at it", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "working", time.cx, true);
  it.see("t1", "done", time.cx, true);
  assert.equal(it.at("t1"), "left");
  time.pass(1e9);
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), "left", "coming back to Herdr isn't looking at the agent");
  it.folds(new Map([["t1", "done"]]));
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), "left", "nor is folding the list");
  it.see("t1", "idle", time.cx, false);
  assert.equal(it.at("t1"), "seen");
  time.pass(1000);
  assert.equal(it.at("t1"), null);
});

test("a light left on goes with the check it stands behind, as its agent goes on to something else", () => {
  for (const next of ["working", "blocked", "waiting", "wrong"]) {
    const it = new Finishes(),
      time = clock();
    it.see("t1", "working", time.cx, true);
    it.see("t1", "done", time.cx, true);
    it.see("t1", next, time.cx, true);
    assert.equal(it.at("t1"), null, next);
  }
});

test("one already finished when it first shows doesn't play, and neither does one that goes back to work", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), null);
  it.see("t2", "working", time.cx, false);
  it.see("t2", "done", time.cx, false);
  it.see("t2", "working", time.cx, false);
  assert.equal(it.at("t2"), null);
  time.pass(100);
  assert.equal(it.at("t2"), null);
});

test("a second finish right after the first plays whole, and one that's closed or whose machine is away is forgotten", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "working", time.cx, false);
  it.see("t1", "done", time.cx, false);
  time.pass(100);
  time.pass(700);
  it.see("t1", "working", time.cx, false);
  it.see("t1", "done", time.cx, false);
  time.pass(100);
  time.pass(1000);
  assert.equal(it.at("t1"), "after", "the first one's timer doesn't end it");
  time.pass(1000);
  assert.equal(it.at("t1"), null);
  it.see("t1", "working", time.cx, false);
  it.see("t2", "working", time.cx, true);
  it.see("t2", "done", time.cx, true);
  it.keep(new Set());
  assert.deepEqual([it.was.size, it.now.size], [0, 0]);
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), null, "back, it finished who knows when");
});

test("one that ends while the list is folded away has no light once it's back", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "working", time.cx, false);
  it.folds(new Map([["t1", "working"]]));
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), null);
});

test("the light left on is a glow on a dark page, and on a pale one a filled check, no bigger than the mark", () => {
  const dark = { background: "#0a0a0a", foreground: "#eeeeee", finished: "#6fae5b" },
    pale = { ...dark, background: "#ffffff", foreground: "#111111" },
    drawn = (t) => findAll(leftOn(t, "t1", "left", 7, 7), (el) => style(el, "size") > 0);
  assert.deepEqual([isDark(dark), isDark(pale)], [true, false]);
  assert.equal(drawn(dark)[0].kind, "svg");
  const [disc] = drawn(pale);
  assert.deepEqual([style(disc, "bg"), style(disc, "size"), style(disc, "left")], [pale.finished, 14, 0]);
});
