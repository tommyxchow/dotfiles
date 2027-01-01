import test from "node:test";
import assert from "node:assert/strict";
import { decidedLog } from "../test/decided-log.mjs";
import { decisionsIn, storiesOf } from "./stories.js";
import { decidedOn, docsOn } from "./today.js";

const NOON = new Date(2026, 11, 24, 12).getTime();
const all = (steps) => {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
};

test("each question counts once however often it's written down, and one sent back not at all", () => {
  const { entries, count } = decidedLog(NOON),
    decisions = all(decisionsIn(entries));
  assert.equal(decidedOn(decisions, NOON).length, count);
  assert.deepEqual(
    decidedOn(decisions, NOON).map(({ title }) => title),
    ["The old computer goes", "Question 111", "Question 112", "Question 113"],
  );
  assert.equal(decidedOn(decisions, NOON - 86_400_000).length, 1, "yesterday's is yesterday's");
  assert.equal(decidedOn(decisions, NOON + 86_400_000).length, 0, "and a new day starts at none");
});

test("Activity's list of what was decided has as many, from the log's own or worked out again", () => {
  const { entries, count } = decidedLog(NOON),
    decisions = all(decisionsIn(entries)),
    listed = (given) =>
      storiesOf(given)
        .flatMap((story) => story.decisions)
        .filter((one) => !one.back && one.at > NOON - 3_600_000).length;
  assert.deepEqual([listed({ entries, decisions }), listed({ entries })], [count, count]);
});

test("a doc handed over twice is one doc", () => {
  const read = (id, minutes, links) => ({ id, at: NOON - minutes * 60_000, kind: "read", links });
  const entries = [
    read("a", 1, ["https://example.com", "/docs/nav/plan.md"]),
    read("b", 2, ["/docs/nav/plan.md"]),
    read("b2", 2, ["/docs/nav/plan.md#the-menu"]),
    read("c", 3, []),
    read("d", 26 * 60, ["/docs/old/plan.md"]),
  ];
  assert.deepEqual(
    docsOn(entries, NOON).map(({ id }) => id),
    ["a", "c"],
    "as it was handed over last",
  );
});
