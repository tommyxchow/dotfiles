import { test } from "node:test";
import assert from "node:assert/strict";
import { RESTS_MS, isWorkedOn, steadyAtWork } from "./at-work.js";

const MIN = 60_000;

test("a session counts as at work at once, through the pause between two turns, and no more a few minutes after its last", () => {
  const on = steadyAtWork({}, ["nav"], 0),
    rests = steadyAtWork(on, [], MIN);
  assert.deepEqual([on, rests], [{ nav: 0 }, { nav: MIN }]);
  assert.equal(steadyAtWork(rests, [], 2 * MIN), rests, "nothing to keep or draw again");
  assert.equal(steadyAtWork(on, ["nav"], 2 * MIN), on);
  assert.deepEqual(steadyAtWork(rests, ["nav"], 2 * MIN), { nav: 0 });
  assert.deepEqual(steadyAtWork(rests, [], MIN + RESTS_MS), {});
});

test("HQ being busy says something only of what it got a while ago", () => {
  const names = new Set(["nav", "hq"]);
  assert.equal(isWorkedOn(names, { by: "Nav", at: 0 }, 9 * 60 * MIN), true);
  assert.equal(isWorkedOn(names, { by: "web", at: 0 }, MIN), false);
  assert.deepEqual(
    [30, 61].map((n) => isWorkedOn(names, { by: undefined, at: 0 }, n * MIN)),
    [true, false],
  );
});
