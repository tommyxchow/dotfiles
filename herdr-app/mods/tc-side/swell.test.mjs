// Tests for swell.js. Run: node --test herdr-app/mods/tc-side/swell.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { host, loadMod } from "../../test/fake-host.mjs";

const { Swell, levelAt } = await loadMod("tc-side/swell.js");
const { SETTLES_MS } = await loadMod("tc-side/rings.js");
const { setStill } = await import("../../shared/motion.js");

// On a clock of the test's own, which each timer moves on by its wait.
function fresh(t, state = {}) {
  host.reset({ window: { visible: true }, ...state });
  const clock = { now: 1_000_000 },
    waits = [],
    drawn = { sidebar: 0, own: 0 };
  t.mock.method(Date, "now", () => clock.now);
  const cx = { timer: { after: (ms, run) => waits.push({ ms, run }) } },
    swell = new Swell(
      () => drawn.own++,
      () => drawn.sidebar++,
    );
  const all = () => {
    const levels = [];
    for (let one; (one = waits.shift()); levels.push(swell.level())) {
      clock.now += one.ms;
      one.run(cx);
    }
    return levels;
  };
  const look = (items, shows = true) =>
    swell.look(
      items.map((one) => (typeof one === "string" ? { key: one } : one)),
      (a, b) => Boolean(a.same && a.same === b.same),
      shows,
      cx,
    );
  look([]);
  clock.now += SETTLES_MS; // It has been open a while.
  return { swell, drawn, clock, all, look };
}

test("something new that needs you brings the light up once and lets it settle, in under two seconds", (t) => {
  const { swell, look, all, drawn } = fresh(t);
  look([]);
  look(["a"]);
  assert.ok(swell.on);
  const levels = all(),
    top = levels.indexOf(Math.max(...levels));
  assert.ok(levels[top] > 0.95 && levels.at(-1) === 0);
  assert.ok(levels.every((one, i) => (i === 0 || i > top ? one <= (levels[i - 1] ?? 1) : one >= levels[i - 1])));
  const jumps = levels.map((one, i) => Math.abs(one - (levels[i - 1] ?? 0)));
  assert.ok(Math.max(...jumps) < 0.2, "in steps too small to see");
  assert.ok(levels.length < 40, `${levels.length} draws of its own view`);
  assert.equal(drawn.sidebar, 1, "and one of the sidebar, as it ends");
  assert.equal(swell.on, false);
  look(["a"]);
  assert.deepEqual(all(), [], "the same thing never does it again");
  assert.deepEqual([levelAt(-1), levelAt(5000)], [0, 0]);
});

test("each new thing does it once, and two together are one", (t) => {
  const { swell, look, all } = fresh(t);
  look(["c", "d"]);
  look(["c", "d", "e"]);
  assert.ok(all().length < 40);
  assert.equal(swell.on, false);
  look(["c", "d", "e", "f"]);
  assert.ok(swell.on);
});

test("what's only read a moment after a start or a reload was there already", (t) => {
  const { swell, look, clock } = fresh(t);
  swell.from = clock.now + SETTLES_MS;
  look(["a"]);
  clock.now += 5000;
  look(["a", "b"]); // The log of your requests, and the docs on a first start.
  assert.equal(swell.on, false);
  clock.now += SETTLES_MS;
  look(["a", "b"]);
  assert.equal(swell.on, false);
  look(["a", "b", "c"]);
  assert.ok(swell.on);
});

test("one that goes by another name now isn't new", (t) => {
  const { swell, look } = fresh(t);
  look([{ key: "doc p", path: "p" }], false);
  look([{ key: "question p-k1", path: "p", ask: {}, same: 1 }]);
  look([{ key: "question 10", ask: {}, same: 1 }]);
  assert.equal(swell.on, false);
  // A request that a stopped session stood for, once you've answered that.
  look([{ key: "request r", isQuiet: true }]);
  look([{ key: "request r", isQuiet: false }]);
  assert.equal(swell.on, false);
});

test("a session that only flickers isn't new, and one that stops again after a minute is", (t) => {
  const { swell, look, clock } = fresh(t);
  const one = { key: "stopped t1", returns: true };
  look([one], false);
  clock.now += 500_000; // The Inbox isn't drawn while nothing changes.
  look([]);
  clock.now += 5000;
  look([one]);
  assert.equal(swell.on, false);
  look(["a"], false);
  clock.now += 61_000;
  look([one, "a"]);
  assert.ok(swell.on);
  look([], false);
  clock.now += 61_000;
  look(["a"]);
  assert.equal(swell.on, false, "a question put back isn't");
});

test("folding the sidebar while it's up ends it, with no draw after that", (t) => {
  const { swell, look, all, drawn } = fresh(t);
  look(["a"]);
  assert.ok(swell.on);
  look(["a"], false);
  assert.equal(swell.on, false);
  all();
  assert.deepEqual(drawn, { sidebar: 0, own: 0 });
});

test("nothing moves with less motion asked for, in a hidden window or in a folded sidebar, nor afterwards for what was seen to come then", (t) => {
  for (const [state, shows, still] of [
    [{}, true, true],
    [{ window: { visible: false } }, true, false],
    [{}, false, false],
  ]) {
    const { swell, look } = fresh(t, state);
    setStill(still);
    look(["a"], shows);
    assert.equal(swell.on, false);
    setStill(false);
    host.state.window = { visible: true };
    look(["a"]);
    assert.equal(swell.on, false);
    t.mock.restoreAll();
  }
});
