import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { digestOf, monthStart, monthWords, weeksIn } = await loadMod("tc-docs/month-days.js");
const at = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime();
const NOW = at(24, 15);
const shipped = (by, when, title, more = {}) => ({
  id: `${by}-${when}`,
  kind: "shipped",
  by,
  at: when,
  title,
  areas: [],
  ...more,
});

test("a month has whole weeks from Monday, with the days around it marked", () => {
  const start = monthStart(NOW),
    weeks = weeksIn(start, NOW);
  assert.equal(monthWords(start), "December 2026");
  assert.deepEqual([weeks.length, weeks[0][0].day, weeks.at(-1)[6].day], [5, "2026-11-30", "2027-01-03"]);
  assert.deepEqual([weeks[0][0].out, weeks[0][1].out, weeks[0][1].number], [true, false, "Dec 1"]);
  assert.equal(weeks.flat().find(({ is }) => is === "today").day, "2026-12-24");
  assert.equal(monthStart(start, -12), new Date(2025, 11, 1).getTime());
});

test("a day keeps how much shipped and the last thing from the session that did the most", () => {
  assert.deepEqual(
    digestOf([
      shipped("small", at(23, 20), "A small fix", { areas: ["nav"] }),
      shipped("big", at(23, 12), "The page is new, and 3 more changes", { areas: ["home", "docs"] }),
      shipped("big", at(23, 10), "The page began", { areas: ["home"] }),
      { kind: "wrong", at: at(23, 9), title: "CI failed" },
    ]),
    { shipped: 3, wrong: 1, says: "The page is new" },
  );
  assert.deepEqual(digestOf([]), { shipped: 0, wrong: 0, says: "" });
});

test("a day is told in one sentence that says what changed, not in a commit's number or how CI goes", () => {
  const { says } = digestOf([
    shipped("glow", at(20, 10), "The glow is softer. It also fades."),
    shipped("glow", at(20, 11), "The rule is on main as 327ed38, and its CI run is still going"),
  ]);
  assert.equal(says, "The glow is softer.");
});
