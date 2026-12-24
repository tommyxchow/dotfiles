import test from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { LINES, cheer } = await loadMod("../shared/cheer.js"),
  { factsOf } = await loadMod("../shared/day-facts.js"),
  { dayOf } = await loadMod("../shared/activity.js");
const MINUTE = 60_000,
  at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const NOON = at(22, 12),
  DAY = () => 0.99; // What picks a line about the day.
const commitsOf = (counts, since = at(1, 0)) => ({
  since,
  days: Object.fromEntries(Object.entries(counts).map(([day, n]) => [`2026-12-${day.padStart(2, "0")}`, { app: n }])),
});
const nothing = { commits: null, entries: null, agents: null, windows: null },
  facts = (known, now = NOON) => factsOf({ ...nothing, ...known }, now);
const says = (id, f) => {
  const line = LINES.find((one) => one.id === id);
  return line.fits(f) ? line.says(f) : null;
};

test("with nothing known, only a line that claims nothing is left, and that's from a game", () => {
  assert.deepEqual(
    LINES.filter((line) => line.fits(facts({}))).map(({ id }) => id),
    ["stalker"],
  );
  host.reset();
  assert.equal(
    cheer(() => facts({}), { now: NOON, random: DAY }),
    "",
  );
});

test("today's commits are set against whole days only, and a record needs a week behind it", () => {
  const week = { 15: 12, 16: 24, 17: 13, 18: 25, 19: 30, 20: 16, 21: 20 };
  const f = facts({ commits: commitsOf({ ...week, 14: 41, 22: 40 }) });
  assert.equal(says("last-weekday", f), "Last Tuesday had 12 commits. Today has 40.");
  assert.equal(says("most-since", f), "40 commits today, the most since December 14.");
  assert.equal(
    says("most-since", facts({ commits: commitsOf({ ...week, 22: 40, 18: 40 }) })),
    null,
    "four days isn't one",
  );
  assert.equal(says("most-since", facts({ commits: commitsOf({ ...week, 22: 40 }) })), null, "nothing known beats it");
  assert.equal(says("week", f), null, "60 this week and 161 the last");
  assert.equal(
    says("week", facts({ commits: commitsOf({ ...week, 22: 150 }) })),
    "This week has more commits than all of last week. It's Tuesday.",
  );
  assert.equal(
    says("last-weekday", facts({ commits: commitsOf({ 22: 40 }, at(20, 0)) })),
    null,
    "last Tuesday wasn't counted",
  );
});
