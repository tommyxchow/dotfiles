// Tests for overkill.mjs. Run: node --test plugins/tc/skills/retro/overkill.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { foundNothing, LINES, looksIn, report, runsSay, waiting } from "./overkill.mjs";

const MINUTE = 60_000;

test("waiting is how long the day's usual piece sat with nobody building it, whatever one left overnight took", () => {
  const took = (...minutes) =>
      Object.fromEntries(["asked", "started", "ready", "live"].map((name, i) => [name, { at: minutes[i] * MINUTE }])),
    shipped = (at, times) => ({ kind: "shipped", at: at * MINUTE, took: times });
  const entries = [
    shipped(100, took(0, 10, 20, 100)),
    shipped(200, took(100, 110, 190, 200)),
    shipped(300, took(0, 10, 20, 300)),
    shipped(900, took(0, 1, 2, 900)),
    { kind: "read", at: 100 * MINUTE },
    shipped(150),
  ];
  assert.deepEqual(waiting(entries, { since: 0, until: 500 * MINUTE }), { of: 3, value: 90 });
  assert.deepEqual(waiting([], { since: 0, until: 1 }), { of: 0, value: 0 });
  // Pushed by the worker itself, so its last commit is when it was done: one that waited, one that didn't, and one whose commit is from before it began.
  const { ready, ...pushed } = took(0, 10, 0, 100),
    byItself = [shipped(100, pushed), shipped(101, pushed), shipped(102, pushed)],
    wrote = { 100: 40, 101: 100, 102: 5 };
  assert.deepEqual(
    waiting(byItself, { since: 0, until: 500 * MINUTE }, (one) => wrote[one.at / MINUTE] * MINUTE),
    { of: 2, value: 70 },
  );
});

test("a failed run is a real bug only when a job ran and failed for good", () => {
  const run = (conclusion, jobs) => ({ conclusion, ...(jobs && { jobs: jobs.map((one) => ({ conclusion: one })) }) });
  const said = runsSay([
    run("success"),
    run("failure", ["success", "failure"]),
    run("failure", ["success", "cancelled"]),
    run("timed_out", ["timed_out"]),
    run("success", ["failure"]),
    run("cancelled"),
  ]);
  assert.deepEqual(said, { of: 4, value: 75 });
});

test("a review found nothing when its opening says so, or calls all it found small", () => {
  const openings = {
    "✅ No blockers.": true,
    "Quick review\n\n✅ No blockers.": true,
    "Deep review. ✅ No blockers.": true,
    "Quick review of 5da8866e1.\n\n❌ 2 small issues, worst first.": true,
    "Quick review\n\n❌ 1 issue, worst first.": false,
    "❌ 2 issues, worst first.": false,
    "1 issue left.": false,
    "❌ 1 issue, minor. The code is right.": true,
    "❌ 2 issues, both low, worst first.": true,
    "❌ 2 issues, worst first. Both are small.": true,
    "❌ 2 small issues, worst first.": true,
    "❌ 3 issues, worst first. All three are low severity.": true,
    "❌ 1 issue, in the tests. It's small.": true,
    "❌ 7 issues, worst first. Fix 1 and 2 before the push: both break something, and both are small.": false,
    "❌ 3 issues, worst first. None is serious: one medium, two small.": false,
    "❌ 2 issues, worst first.\n\nBoth are small.": false,
  };
  for (const [opening, nothing] of Object.entries(openings)) assert.equal(foundNothing(opening), nothing, opening);
});

test("each look of a reviewer counts from its brief to its report, never the building before it or the wait between two", () => {
  const line = (minute, type, content, more) => ({
      timestamp: new Date(minute * MINUTE).toISOString(),
      type,
      message: { content },
      ...more,
    }),
    handBack = (message) => [{ type: "tool_use", name: "SubagentHandback", input: { message } }];
  const looks = looksIn([
    { timestamp: new Date(0).toISOString(), type: "attachment", attachment: { type: "queued_command" } },
    line(30, "user", "Final task review."),
    line(30, "user", [{ type: "text", text: "the skill" }], { isMeta: true }),
    line(33, "user", [{ type: "tool_result", content: "the diff" }]),
    line(36, "assistant", handBack("❌ 1 issue.")),
    line(36, "user", [{ type: "tool_result", content: "delivered" }]),
    line(40, "user", "<task-notification>a command ended</task-notification>", {
      isMeta: true,
      origin: { kind: "task-notification" },
    }),
    line(90, "user", "The coordinator sent a message: read only the fix.", {
      isMeta: true,
      origin: { kind: "coordinator" },
    }),
    line(92, "assistant", handBack("✅ No blockers.")),
    line(99, "user", "One more thing."),
  ]);
  assert.deepEqual(looks, [
    { report: "❌ 1 issue.", at: 36 * MINUTE, minutes: 6 },
    { report: "✅ No blockers.", at: 92 * MINUTE, minutes: 2 },
  ]);
});

test("the report marks what's past its line, says whether each cut held, and names a number that led to none in two weeks", () => {
  const tests = LINES.find(({ id }) => id === "tests"),
    got = {
      tests: { of: 40_000, value: tests.over + 1 },
      waiting: { of: 9, value: 10 },
      "clean-reviews": { of: 2, value: 100 },
    };
  const cut = (id) => ({ day: "2026-12-10", cut: id, was: 200, commit: "abc1234", says: "Cut it." }),
    start = { day: "2026-12-09", numbers: {} };
  const says = report("2026-12-23", got, [start, cut("tests"), cut("waiting")]);
  assert.match(says, /^ {2}OVER {2}tests: /m);
  assert.match(says, /^ {2}ok {4}waiting: /m);
  assert.match(says, /^ {2}few {3}clean-reviews: /m);
  assert.match(says, /^ {2}\? {5}false-alarms: /m);
  assert.match(says, /tests \(abc1234\): 200 then, \d+ now, DIDN'T HOLD\. Cut it\./);
  assert.match(says, /waiting \(abc1234\): 200 then, 10 now, held\./);
  assert.match(
    report("2026-12-10", got, [start, cut("tests")]),
    /200 then, too early to tell/,
    "the day it was made is mostly from before it",
  );
  assert.match(says, /^No cut in 14 days, .*: (?!.*\b(?:tests|waiting)\b).*clean-reviews/m);
  assert.doesNotMatch(report("2026-12-22", got, [start]), /No cut in/);
});
