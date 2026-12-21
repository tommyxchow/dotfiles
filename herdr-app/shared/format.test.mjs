// Run: node --test herdr-app/shared/format.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { clock as spendClock } from "../../bin/token-spend.mjs";
import { clock as watchClock } from "../../plugins/tc/skills/hq/watch.mjs";
import { clock as retroClock } from "../../plugins/tc/skills/retro/day.mjs";
import { compact as badgeCompact } from "../badge.mjs";
import { clock, compact, count, day, daysAgo, duration, longDay, moment, thousands } from "./format.js";

const FORMATS = JSON.parse(readFileSync(new URL("../test/formats.json", import.meta.url), "utf8"));
const at = (...when) => new Date(...when).getTime();

// The status line's durations are checked against the same table in .claude/statusline-command.test.sh.
test("the scripts outside the mods write the same forms", () => {
  for (const [hour, minute, says] of FORMATS.clock) for (const one of [clock, spendClock, watchClock, retroClock]) assert.equal(one(at(2026, 11, 19, hour, minute)), says);
  for (const [seconds, says] of FORMATS.duration) assert.equal(duration(seconds * 1000), says);
  for (const [n, says] of FORMATS.compact) for (const one of [compact, badgeCompact]) assert.equal(one(n), says);
});

test("when something happened steps down with age", () => {
  const now = at(2026, 11, 19, 0, 30), says = (when, more) => day(when, { now, ...more });
  const today = at(2026, 11, 19, 0, 5), yesterday = at(2026, 11, 18, 23, 59), six = at(2026, 11, 13, 9, 0), seven = at(2026, 11, 12, 9, 0), old = at(2025, 11, 5, 15, 40);
  const all = [today, yesterday, six, seven, old];
  assert.deepEqual(all.map((when) => says(when)), ["12:05am", "Yesterday", "Sun", "Dec 12", "Dec 5, 2025"]);
  assert.deepEqual(all.map((when) => says(when, { time: true })), ["12:05am", "Yesterday 11:59pm", "Sun 9:00am", "Dec 12", "Dec 5, 2025"]);
  assert.deepEqual(all.map((when) => says(when, { time: true, within: true })), ["12:05am", "yesterday 11:59pm", "Sun 9:00am", "Dec 12", "Dec 5, 2025"]);
  assert.deepEqual(all.map((when) => says(when, { spelled: true })), ["12:05am", "yesterday", "Sunday", "December 12", "December 5, 2025"]);
  assert.equal(says(at(2026, 11, 20, 1, 0)), "1:00am", "a clock running ahead reads as today");
  assert.equal(daysAgo(at(2026, 10, 1, 0, 30), at(2026, 10, 2, 0, 0)), 1, "one day, though the clocks went back in it");
});

test("a moment in full", () => {
  assert.equal(moment(at(2026, 11, 5, 15, 40)), "Saturday, December 5, 2026 at 3:40pm");
  assert.equal(longDay(at(2026, 11, 5)), "Saturday, December 5");
});

test("a duration in a sentence is one unit spelled out", () => {
  const MIN = 60_000, says = (minutes) => duration(minutes * MIN, { words: true });
  assert.deepEqual([0.9, 1, 3, 59, 60, 150, 1439, 1440, 3000].map(says), ["under a minute", "1 minute", "3 minutes", "59 minutes", "1 hour", "2 hours", "23 hours", "1 day", "2 days"]);
  assert.equal(duration(-1), "0m");
});

test("a count has its unit's right form and a comma from four digits", () => {
  assert.deepEqual([0, 1, 12, 1204].map((n) => count(n, "file")), ["0 files", "1 file", "12 files", "1,204 files"]);
  assert.equal(count(2, "match", "matches"), "2 matches");
  assert.deepEqual([999, 1000, 1234567].map(thousands), ["999", "1,000", "1,234,567"]);
  assert.equal(thousands("1204.50"), "1,204.50");
});
