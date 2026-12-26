import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { StepTimes, howLong, usualOf } = await loadMod("tc-side/step-times.js"),
  { clock } = await loadMod("../shared/format.js");
const MIN = 60_000,
  T0 = 1_700_000_000_000;
const agent = (step, busy = true, born = T0, more) => ({ address: "a", step, sure: true, busy, born, ...more });
// As it is while nobody can tell its step.
const unsure = (step, busy = true, more) => agent(step, busy, T0, { sure: false, ...more });
// Looks every few seconds from one minute to another, as the sidebar does.
const run = (times, one, from, to) => {
  for (let at = T0 + from * MIN; at <= T0 + to * MIN; at += 5000) times.look([one], at);
};
const fresh = (kept) => {
  host.reset({ localStorage: kept ? { "step.times": JSON.stringify(kept) } : {} });
  return new StepTimes(true);
};
const says = (times, step, at) => times.says("a", step, T0 + at * MIN);

test("a step's time is said beside what's usual, and past that only that it's longer", () => {
  const past = [10, 10, 10, 15, 20, 20, 30, 30, 30];
  assert.deepEqual(usualOf(past), { low: 10, high: 30 });
  assert.equal(howLong("review", 6 * MIN, past), "Review for 6m, usually 10 to 30m");
  assert.equal(howLong("review", 30.9 * MIN, past), "Review for 30m, usually 10 to 30m");
  assert.equal(howLong("review", 31 * MIN, past), "Review for 31m, longer than usual");
  assert.equal(howLong("review", 6 * MIN, [1, 1, 1, 1, 1, 9, 9, 9]), "Review for 6m, usually up to 10m");
  assert.equal(howLong("build", 6 * MIN, [40, 40, 40, 40, 90, 90, 90, 90]), "Build for 6m, usually 40m to 1h 30m");
});

test("time it waits for you isn't in it", () => {
  const times = fresh();
  run(times, agent("build"), 0, 5);
  run(times, agent("build", false), 5, 45);
  run(times, agent("build"), 45, 48);
  assert.match(says(times, "build", 48), /^Build since .+, at work for 8m, usually/);
  assert.equal(says(times, "review", 48), null, "another step than the one it's known at");
});

test("since when it's at its step comes before how long, and is all there is of one at rest or only just there", () => {
  const now = Date.now(),
    past = [10, 10, 10, 15, 20, 20, 30, 30, 30],
    began = now - 25 * MIN;
  assert.equal(
    howLong("review", 6 * MIN, past, began, now),
    `Review since ${clock(began)}, at work for 6m, usually 10 to 30m`,
  );
  assert.equal(howLong("review", 0.5 * MIN, past, began, now), `Review since ${clock(began)}`);
  assert.equal(howLong("review", null, past, began, now), `Review since ${clock(began)}`);
  assert.equal(howLong("review", null, past, null, now), null);
  const times = fresh();
  run(times, agent("build"), 0, 5);
  const at = T0 + 5 * MIN;
  assert.equal(times.says("a", "build", at, true), `Build since ${clock(T0)}`, "at rest its time at work is no news");
});

test("when a step began is known only where that was seen, and stays through turns and reloads", () => {
  const times = fresh(),
    began = (it, step) => (it.began("a", step) == null ? null : (it.began("a", step) - T0) / MIN);
  run(times, agent("build"), 0, 5);
  assert.equal(began(times, "build"), 0);
  run(times, agent("build", false), 5, 20);
  run(times, agent("review"), 20, 25);
  assert.deepEqual([began(times, "review"), began(times, "build")], [20, null]);
  const again = new StepTimes(true);
  run(again, agent("review"), 25.2, 27);
  assert.equal(began(again, "review"), 20);
  run(again, agent("review"), 90, 92);
  assert.equal(began(again, "review"), null, "it could have gone on and back meanwhile");
  const old = fresh();
  old.look([agent("build", true, T0 - 600 * MIN)], T0);
  assert.equal(began(old, "build"), null, "at work since before anyone looked");
});

test("a finished step joins the past ones, and a passing one doesn't", () => {
  const times = fresh(),
    before = times.past.build;
  run(times, agent("build"), 0, 12);
  run(times, agent("review"), 12, 12.5);
  run(times, agent(null), 12.5, 13);
  assert.deepEqual(times.past.build, [...before.slice(1), 12]);
  assert.equal(times.past.review.length, 40);
  assert.ok(!times.past.review.includes(0));
  assert.equal(says(times, "build", 13), null);
});

test("a reload goes on counting, and a computer asleep makes it unknown", () => {
  const times = fresh();
  run(times, agent("build"), 0, 5);
  const again = new StepTimes(true);
  run(again, agent("build"), 5.2, 7);
  assert.match(says(again, "build", 7), /^Build since .+, at work for 7m/);
  run(again, agent("build"), 90, 92);
  assert.equal(says(again, "build", 92), null);
  run(again, agent("review"), 92, 95);
  assert.match(says(again, "review", 95), /^Review since .+, at work for 3m/);
});

test("steps not known for a moment change nothing, and a broken record starts over", () => {
  const times = fresh();
  run(times, agent("build"), 0, 3);
  run(times, unsure(""), 3, 4);
  run(times, agent(""), 4, 4.5);
  run(times, agent("build"), 4, 6);
  assert.match(says(times, "build", 6), /^Build since .+, at work for 6m/);
  host.reset({ localStorage: { "step.times": "{nope" } });
  assert.equal(new StepTimes(true).past.build.length, 40);
  for (const kept of [
    { on: 3, past: null },
    { on: [1, null, ["a"], ["a", 5]], past: { build: 5, review: {} } },
  ]) {
    const odd = fresh(kept);
    run(odd, agent("build"), 0, 3);
    run(odd, agent("review"), 3, 4);
    assert.deepEqual([odd.past.build.length, odd.past.review.length], [40, 40]);
  }
});

test("while its step can't be told, only its time at work counts, and a step it reached unseen has no time", () => {
  const times = fresh(),
    before = times.past.build;
  run(times, agent("build"), 0, 4);
  run(times, unsure("", false), 4, 94);
  run(times, agent("build"), 94, 96);
  assert.match(
    says(times, "build", 96),
    /^Build since .+, at work for 6m/,
    "an idle hour and a half beside another agent isn't in it",
  );
  run(times, unsure("build"), 96, 280);
  run(times, agent("review"), 280, 283);
  assert.equal(says(times, "review", 283), null);
  assert.deepEqual(times.past.build, before);
});
