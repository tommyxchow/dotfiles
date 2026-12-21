import { test } from "node:test";
import assert from "node:assert/strict";
import { budgetIn, daysOf, dollars, mondayOf, readWindows, until, windowsNow } from "./usage.js";

const NOW = new Date(2026, 11, 20, 15, 0).getTime(), HOUR = 3_600_000; // A Sunday.
const limits = (id, used, inHours) => `${id}:${used}:${(NOW + inHours * HOUR) / 1000}`;

test("the latest window counts, at the most any session saw of it, and one that has reset says nothing", () => {
  const behind = readWindows({ limits: `${limits("5h", 40, 2)} ${limits("7d", 10, 50)}` }), newest = readWindows({ limits: `${limits("5h", 82, 2)} ${limits("7d", 12, 50)}` }), old = readWindows({ limits: `${limits("5h", 99, -1)} ${limits("7d", 95, -20)}` });
  assert.deepEqual(windowsNow([behind, newest, old], NOW).map(({ name, used, resets }) => [name, used, (resets - NOW) / HOUR]), [["5 hours", 82, 2], ["7 days", 12, 50]]);
  assert.deepEqual(windowsNow([old], NOW), []);
  const next = readWindows({ limits: limits("5h", 3, 5) });
  assert.equal(windowsNow([newest, next], NOW)[0].used, 3, "a window that began since starts low again");
});

test("words with no time don't bring back a window that is known to have reset", () => {
  assert.deepEqual(windowsNow([readWindows({ limits: limits("5h", 82, -1) }), readWindows({ usage: "5h 82%" })], NOW), []);
});

test("a plan with only a weekly window has one bar", () => {
  assert.deepEqual(windowsNow([readWindows({ limits: limits("7d", 40, 50) })], NOW).map(({ id, used }) => [id, used]), [["7d", 40]]);
});

test("a session from before the new label is read by its words, with no reset", () => {
  assert.deepEqual(readWindows({ usage: "5h 82% 1h48m · 7d out" }), [{ id: "5h", used: 82, resets: null }, { id: "7d", used: 100, resets: null }]);
  assert.deepEqual(readWindows({}), []);
  assert.deepEqual(windowsNow([readWindows({ usage: "7d 90%" }), readWindows({ limits: limits("7d", 12, 50) })], NOW)[0].used, 12, "one that says when it resets is known to be current");
});

test("time to go reads as two units at most", () => {
  const said = [0.2, 60, 166, 75 * 60, 72 * 60].map((minutes) => until(NOW + minutes * 60_000, NOW));
  assert.deepEqual(said, ["1m", "1h", "2h 46m", "3d 3h", "3d"]);
});

test("the week starts on Monday, and a commit from before it or a clock ahead of now isn't in it", () => {
  const monday = mondayOf(NOW);
  assert.equal(new Date(monday).getDay(), 1);
  const days = daysOf([monday - 1, monday, monday + 5, NOW - HOUR, NOW + HOUR], NOW);
  assert.deepEqual(days.map(({ count }) => count), [2, 0, 0, 0, 0, 0, 1]);
  assert.equal(days[6].is, "today");
  assert.deepEqual(daysOf([], monday + HOUR).map(({ is }) => is), ["today", ...Array(6).fill("ahead")]);
});

test("a budget is a plain number of dollars", () => {
  assert.deepEqual(["250", "$1,250.50", "0", "", "lots", "-5"].map(budgetIn), [250, 1250.5, 0, null, null, null]);
});

test("dollars read in whole ones with commas, without Intl, which Herdr's engine doesn't have", () => {
  const { Intl } = globalThis;
  delete globalThis.Intl;
  try { assert.deepEqual([0, 7.6, 999, 1459.54, 1234567].map(dollars), ["$0", "$8", "$999", "$1,460", "$1,234,567"]); } finally { globalThis.Intl = Intl; }
});
