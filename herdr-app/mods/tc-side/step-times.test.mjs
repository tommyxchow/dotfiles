import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { StepTimes, howLong, usualOf } = await loadMod("tc-side/step-times.js");
const MIN = 60_000, T0 = 1_700_000_000_000;
const agent = (step, busy = true, born = T0, more) => ({ address: "a", step, sure: true, busy, born, ...more });
// As it is while nobody can tell its step.
const unsure = (step, busy = true, more) => agent(step, busy, T0, { sure: false, ...more });
// Looks every few seconds from one minute to another, as the sidebar does.
const run = (times, one, from, to) => { for (let at = T0 + from * MIN; at <= T0 + to * MIN; at += 5000) times.look([one], at); };
const fresh = (kept) => { host.reset({ localStorage: kept ? { "step.times": JSON.stringify(kept) } : {} }); return new StepTimes(true); };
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

test("with too few past ones it's only how long, and under a minute nothing", () => {
  assert.equal(howLong("uat", 6 * MIN, [5, 5, 5]), "UAT for 6m");
  assert.equal(howLong("plan", 6 * MIN), "Plan for 6m");
  assert.equal(howLong("build", 59_000, []), null);
  assert.equal(howLong("nope", 6 * MIN), null);
  assert.equal(howLong("shipped", 6 * MIN), null, "one that waits to be merged hasn't shipped");
});

test("time it waits for you isn't in it", () => {
  const times = fresh();
  run(times, agent("build"), 0, 5); run(times, agent("build", false), 5, 45); run(times, agent("build"), 45, 48);
  assert.match(says(times, "build", 48), /^Build for 8m, usually/);
  assert.equal(says(times, "review", 48), null, "another step than the one it's known at");
});

test("a finished step joins the past ones, and a passing one doesn't", () => {
  const times = fresh(), before = times.past.build;
  run(times, agent("build"), 0, 12); run(times, agent("review"), 12, 12.5); run(times, agent(null), 12.5, 13);
  assert.deepEqual(times.past.build, [...before.slice(1), 12]);
  assert.equal(times.past.review.length, 40); assert.ok(!times.past.review.includes(0));
  assert.equal(says(times, "build", 13), null);
});

test("a step nobody saw start has no time, and the next one has", () => {
  const times = fresh(), before = times.past.build;
  run(times, agent("build", true, T0 - 60 * MIN), 0, 5);
  assert.equal(says(times, "build", 5), null);
  run(times, agent("review", true, T0 - 60 * MIN), 5, 9);
  assert.match(says(times, "review", 8), /^Review for 3m/);
  assert.deepEqual(times.past.build, before, "what wasn't seen whole isn't learned from");
});

test("a reload goes on counting, and a computer asleep makes it unknown", () => {
  const times = fresh(); run(times, agent("build"), 0, 5);
  const again = new StepTimes(true); run(again, agent("build"), 5.2, 7);
  assert.match(says(again, "build", 7), /^Build for 7m/);
  run(again, agent("build"), 90, 92);
  assert.equal(says(again, "build", 92), null);
  run(again, agent("review"), 92, 95);
  assert.match(says(again, "review", 95), /^Review for 3m/);
});

test("steps not known for a moment change nothing, and a broken record starts over", () => {
  const times = fresh(); run(times, agent("build"), 0, 3); run(times, unsure(""), 3, 4); run(times, agent(""), 4, 4.5); run(times, agent("build"), 4, 6);
  assert.match(says(times, "build", 6), /^Build for 6m/);
  host.reset({ localStorage: { "step.times": "{nope" } }); assert.equal(new StepTimes(true).past.build.length, 40);
  for (const kept of [{ on: 3, past: null }, { on: [1, null, ["a"], ["a", 5]], past: { build: 5, review: {} } }]) {
    const odd = fresh(kept); run(odd, agent("build"), 0, 3); run(odd, agent("review"), 3, 4);
    assert.deepEqual([odd.past.build.length, odd.past.review.length], [40, 40]);
  }
});

test("while its step can't be told, only its time at work counts, and a step it reached unseen has no time", () => {
  const times = fresh(), before = times.past.build;
  run(times, agent("build"), 0, 4); run(times, unsure("", false), 4, 94); run(times, agent("build"), 94, 96);
  assert.match(says(times, "build", 96), /^Build for 6m/, "an idle hour and a half beside another agent isn't in it");
  run(times, unsure("build"), 96, 280); run(times, agent("review"), 280, 283);
  assert.equal(says(times, "review", 283), null); assert.deepEqual(times.past.build, before);
});

test("a step its session named while the window was hidden is as good as seen, though not one it went back to", () => {
  const times = fresh(), before = times.past;
  run(times, agent("build"), 0, 2); run(times, unsure("build", true, { said: "build" }), 2, 10); run(times, unsure("review", true, { said: "review" }), 10, 14);
  assert.match(says(times, "review", 14), /^Review for 4m/); assert.equal(times.past.build.at(-1), 10);
  run(times, unsure("build", true, { said: "build" }), 14, 16);
  assert.equal(says(times, "build", 16), null); assert.deepEqual(times.past.review, before.review);
});

test("an agent that was gone, or first seen after the computer slept, has no known time", () => {
  const times = fresh(); run(times, agent("build"), 0, 3);
  times.look([], T0 + 30 * MIN); run(times, agent("build"), 63, 66);
  assert.equal(says(times, "build", 66), null);
  const slept = fresh(); run(slept, agent("build"), 0, 3); run(slept, unsure(""), 600, 600.5); run(slept, agent("build"), 600.5, 603);
  assert.equal(says(slept, "build", 603), null);
});

test("the first step of one watched since it started is known, however late it comes", () => {
  const times = fresh(); run(times, agent(""), 0, 5); run(times, agent("build"), 5, 9);
  assert.match(says(times, "build", 9), /^Build for 4m/);
  // Claude started in a shell that was open for hours, and another computer that only now connected.
  const old = T0 - 300 * MIN, later = fresh(); later.look([], T0 - 5000);
  run(later, agent("", true, old), 0, 5); run(later, agent("build", true, old), 5, 9);
  assert.match(says(later, "build", 9), /^Build for 4m/);
  const far = fresh(); far.look([], T0 - 5000); run(far, agent("build", true, old, { address: "mac/t1" }), 0, 5);
  assert.equal(far.says("mac/t1", "build", T0 + 5 * MIN), null);
});

test("a step with no past learns its usual from the eighth on", () => {
  const times = fresh(); let at = 0;
  for (let i = 0; i < 8; i++) { run(times, agent("plan"), at, at + 6); run(times, agent("build"), at + 6, at + 7); at += 7; }
  run(times, agent("plan"), at, at + 3);
  assert.equal(says(times, "plan", at + 3), "Plan for 3m, usually 5 to 10m");
});

test("falling back to an old label or a plan while its step can't be told isn't a step it went to", () => {
  const times = fresh(), before = times.past; run(times, agent("build"), 0, 20);
  run(times, unsure("plan", true, { said: "plan" }), 20, 25); run(times, agent("build"), 25, 28);
  assert.equal(says(times, "build", 28), null); assert.deepEqual(times.past, before);
});

test("hours at work unseen aren't one long step, a few minutes are, and its own label is as good as seen", () => {
  const times = fresh(), before = times.past; run(times, agent("build"), 0, 10); run(times, unsure(""), 10, 130); run(times, agent("build"), 130, 132);
  assert.equal(says(times, "build", 132), null); run(times, agent("review"), 132, 133); assert.deepEqual(times.past, before);
  const short = fresh(); run(short, agent("build"), 0, 10); run(short, unsure(""), 10, 13); run(short, agent("build"), 13, 14); run(short, unsure(""), 14, 18);
  assert.match(says(short, "build", 18), /^Build for 18m/);
  const named = fresh(); run(named, agent("build"), 0, 10); run(named, unsure("build", true, { said: "build" }), 10, 30);
  assert.match(says(named, "build", 30), /^Build for 30m/);
});
