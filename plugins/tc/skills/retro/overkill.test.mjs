// Tests for overkill.mjs. Run: node --test plugins/tc/skills/retro/overkill.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { foundNothing, LINES, report, runsSay, waiting } from "./overkill.mjs";

const MINUTE = 60_000;

test("waiting is how long the day's usual piece sat with nobody building it, whatever one left overnight took", () => {
  const took = (...minutes) => Object.fromEntries(["asked", "started", "ready", "live"].map((name, i) => [name, { at: minutes[i] * MINUTE }])), shipped = (at, times) => ({ kind: "shipped", at: at * MINUTE, took: times });
  const entries = [shipped(100, took(0, 10, 20, 100)), shipped(200, took(100, 110, 190, 200)), shipped(300, took(0, 10, 20, 300)), shipped(900, took(0, 1, 2, 900)), { kind: "read", at: 100 * MINUTE }, shipped(150)];
  assert.deepEqual(waiting(entries, { since: 0, until: 500 * MINUTE }), { of: 3, value: 90 });
  assert.deepEqual(waiting([], { since: 0, until: 1 }), { of: 0, value: 0 });
});

test("a failed run is a real bug only when a job ran and failed for good", () => {
  const run = (conclusion, jobs, minutes = 10) => ({ conclusion, startedAt: "2026-12-22T10:00:00Z", updatedAt: new Date(Date.parse("2026-12-22T10:00:00Z") + minutes * MINUTE).toISOString(), ...(jobs && { jobs: jobs.map((one) => ({ conclusion: one })) }) });
  const said = runsSay([run("success"), run("failure", ["success", "failure"]), run("failure", ["success", "cancelled"], 15), run("timed_out", ["timed_out"], 25), run("success", ["failure"]), run("cancelled")]);
  assert.deepEqual(said, { alarms: { of: 4, value: 75 }, minutes: { of: 5, value: 70 } });
});

test("a review says in its first mark whether anything has to be fixed", () => {
  assert.deepEqual(["✅ No blockers.", "❌ 2 issues, worst first.", "1 issue left."].map(foundNothing), [true, false, false]);
});

test("the report marks what's past its line, says whether each cut held, and names a number that led to none in two weeks", () => {
  const tests = LINES.find(({ id }) => id === "tests"), got = { tests: { of: 40_000, value: tests.over + 1 }, waiting: { of: 9, value: 10 }, "clean-reviews": { of: 2, value: 100 } };
  const cut = (id) => ({ day: "2026-12-10", cut: id, was: 200, commit: "abc1234", says: "Cut it." }), start = { day: "2026-12-09", numbers: {} };
  const says = report("2026-12-23", got, [start, cut("tests"), cut("waiting")]);
  assert.match(says, /^ {2}OVER {2}tests: /m);
  assert.match(says, /^ {2}ok {4}waiting: /m);
  assert.match(says, /^ {2}few {3}clean-reviews: /m);
  assert.match(says, /^ {2}\? {5}false-alarms: /m);
  assert.match(says, /tests \(abc1234\): 200 then, \d+ now, DIDN'T HOLD\. Cut it\./);
  assert.match(says, /waiting \(abc1234\): 200 then, 10 now, held\./);
  assert.match(report("2026-12-10", got, [start, cut("tests")]), /200 then, too early to tell/, "the day it was made is mostly from before it");
  assert.match(says, /^No cut in 14 days, .*: (?!.*\b(?:tests|waiting)\b).*unread-docs/m);
  assert.doesNotMatch(report("2026-12-22", got, [start]), /No cut in/);
});
