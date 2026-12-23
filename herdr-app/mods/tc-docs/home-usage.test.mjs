import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { budgetIn, dollars, markWords, mondayOf, paceOf, readWindows, timeOf, until, windowLine, windowsNow } = await loadMod("tc-docs/home-usage.js");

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
  assert.deepEqual(readWindows({ usage: "5h 82% 1h 48m · 7d out 4d 6h" }), [{ id: "5h", used: 82, resets: null }, { id: "7d", used: 100, resets: null }]);
  assert.deepEqual(readWindows({}), []);
  assert.deepEqual(windowsNow([readWindows({ usage: "7d 90%" }), readWindows({ limits: limits("7d", 12, 50) })], NOW)[0].used, 12, "one that says when it resets is known to be current");
});

test("time to go reads as two units at most", () => {
  const said = [0.2, 60, 166, 75 * 60, 72 * 60].map((minutes) => until(NOW + minutes * 60_000, NOW));
  assert.deepEqual(said, ["1m", "1h", "2h 46m", "3d 3h", "3d"]);
});

test("the week starts on Monday, on a Sunday and on the Monday itself", () => {
  const monday = new Date(2026, 11, 14).getTime();
  assert.deepEqual([mondayOf(NOW), mondayOf(monday), mondayOf(monday - 1)], [monday, monday, new Date(2026, 11, 7).getTime()]);
});

test("a budget is a plain number of dollars", () => {
  assert.deepEqual(["250", "$1,250.50", "0", "", "lots", "-5"].map(budgetIn), [250, 1250.5, 0, null, null, null]);
});

test("dollars read in whole ones with commas, without Intl, which Herdr's engine doesn't have", () => {
  const { Intl } = globalThis;
  delete globalThis.Intl;
  try { assert.deepEqual([0, 7.6, 999, 1459.54, 1234567].map(dollars), ["$0", "$8", "$999", "$1,460", "$1,234,567"]); } finally { globalThis.Intl = Intl; }
});

test("a window's pace says what it comes to by its reset, or when it runs out before that", () => {
  const five = (used, left) => paceOf({ used, ...timeOf({ id: "5h", resets: NOW + left * HOUR }) }, NOW);
  assert.deepEqual(five(20, 2.5), { gone: 50, ends: 40, out: null });
  assert.deepEqual(five(80, 2.5), { gone: 50, ends: 160, out: NOW + 0.625 * HOUR });
  assert.equal(five(51, 2.5).out, null, "as good as even");
  assert.equal(five(100, 2), null, "one that's used up has nowhere left to go");
  assert.equal(five(30, 4.8).ends, null, "too soon to tell");
  assert.equal(timeOf({ id: "7d", resets: null }), null);
});

test("the line and the mark's tooltip agree on how a window is going", () => {
  const time = timeOf({ id: "7d", resets: NOW + 0.13 * 168 * HOUR }), says = (used, at = NOW) => { const pace = paceOf({ used, ...time }, at); return [windowLine({ used }, pace, time, () => "Mon 9:00am"), markWords("87% of the week has gone", `You've used ${used}%`, pace).split(". ")[1]]; };
  assert.deepEqual(says(83), ["87% of the week gone, on pace to end at 95%", "You've used 83%, so you have a little to spare."]);
  assert.deepEqual(says(92), ["87% of the week gone, on pace to run out Mon 9:00am", "You've used 92%, so you're going a little too fast to last."]);
  assert.deepEqual(says(87), ["87% of the week gone, about even", "You've used 87%, so you're about even."]);
  assert.deepEqual(says(3, time.from + 5 * HOUR), ["2% of the week gone", "It's too early to say where this ends."]);
  assert.equal(says(0)[0], "87% of the week gone, nothing used yet");
});
