import { test } from "node:test";
import assert from "node:assert/strict";
import { theme } from "../test/fake-host.mjs";

const { Finishes, LINGERS, Shine } = await import("./finish.js");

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
  time.pass(LINGERS.finished - 1);
  assert.equal(it.at("t1"), "after", "the green stays for its time");
  time.pass(1);
  assert.equal(it.at("t1"), "goes");
  time.pass(1000);
  assert.equal(it.at("t1"), null);
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), null, "once");
  assert.equal(it.checks("t1"), true, "and leaves its check");
  it.see("t1", "idle", time.cx, false);
  assert.equal(it.checks("t1"), false, "until you've opened it");
});

test("one you open while the list is folded away has no check left", () => {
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

test("one that ends while Herdr isn't in front never plays, and has its check until you've looked at it", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "working", time.cx, true);
  it.see("t1", "done", time.cx, true);
  time.pass(100);
  it.see("t1", "done", time.cx, false);
  it.folds(new Map([["t1", "done"]]));
  it.see("t1", "done", time.cx, false);
  time.pass(1e9);
  assert.deepEqual([it.at("t1"), it.checks("t1")], [null, true], "not as you come back either");
  it.see("t1", "idle", time.cx, false);
  assert.equal(it.checks("t1"), false);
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
  time.pass(LINGERS.finished);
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

test("the light behind a check holds for its time and then goes, and never plays late", () => {
  const it = new Shine(),
    time = clock();
  it.starts(0);
  assert.ok(it.draw(theme(), "told", 0, 0, time.cx, 10).length);
  time.pass(LINGERS.sent - 1);
  assert.equal(it.at(LINGERS.sent), "before");
  time.pass(1);
  assert.equal(it.at(LINGERS.sent + 11), "after");
  assert.equal(it.at(LINGERS.sent + 600), "after", "a draw meanwhile doesn't cut it off");
  assert.equal(it.at(10_000), null);
  it.starts(0);
  assert.equal(it.at(1001), null, "one nobody drew has nobody to play to");
});

test("one that ends while the list is folded away doesn't play once it's back", () => {
  const it = new Finishes(),
    time = clock();
  it.see("t1", "working", time.cx, false);
  it.folds(new Map([["t1", "working"]]));
  it.see("t1", "done", time.cx, false);
  assert.equal(it.at("t1"), null);
});
