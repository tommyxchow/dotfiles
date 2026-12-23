import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { budgetIn, budgetLine, dollars, markWords, mondayOf, paceOf, periodOf, readWindows, standing, timeOf, until, windowLine, windowsNow } = await loadMod("tc-docs/home-usage.js");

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

test("a budget is one or two amounts, for a week unless it says a month", () => {
  assert.deepEqual(["250", "$1,250.50 month", "300 500 month", "500 300 week"].map(budgetIn), [{ aim: 250, limit: null, every: "week" }, { aim: 1250.5, limit: null, every: "month" }, { aim: 300, limit: 500, every: "month" }, { aim: 300, limit: 500, every: "week" }]);
  assert.deepEqual(["0", "", "lots", "-5", ",", "0 500 month", "300 year"].map(budgetIn), [0, null, null, null, null, null, null]);
});

test("a month's line, by its weekdays, from its first day to its last", () => {
  const two = { aim: 300, limit: 500, every: "month" }, one = { ...two, limit: null };
  const line = (budget, spent, ...at) => { const now = new Date(...at).getTime(); return budgetLine(budget, spent, standing(budget, spent, now), now); };
  assert.equal(line(two, 0, 2026, 11, 16, 12), "50% of weekdays gone, nothing spent yet");
  assert.equal(line(two, 120, 2026, 11, 16, 12), "50% of weekdays gone, on pace for about $240");
  assert.equal(line(two, 200, 2026, 11, 16, 12), "50% of weekdays gone, on pace to reach $300 on Dec 24");
  assert.equal(line(two, 340, 2026, 11, 28, 12), "About $40 past your $300, on pace for about $401");
  assert.equal(line(two, 540, 2026, 11, 28, 12), "About $40 over your $500 limit. Starts again Jan 1.");
  assert.equal(line(one, 340, 2026, 11, 28, 12), "About $40 over your $300. Starts again Jan 1.");
  assert.equal(line(one, 300.3, 2026, 11, 28, 12), "Right at your $300. Starts again Jan 1.");
  assert.equal(line(two, 5, 2026, 11, 1, 9), "1% of weekdays gone");
  assert.equal(line(two, 290, 2026, 11, 31, 23, 59), "99% of weekdays gone, on pace for about $290");
  assert.equal(line(two, 150, 2026, 1, 14, 12), "50% of weekdays gone, on pace for about $300", "28 days, on a Saturday");
});

test("a month runs from midnight to midnight, through a clock change too", () => {
  for (const [month, days] of [[1, 28], [2, 31], [10, 30], [11, 31]]) {
    const { from, to } = periodOf("month", new Date(2026, month, 15).getTime());
    assert.deepEqual([from, to], [new Date(2026, month, 1).getTime(), new Date(2026, month, days + 1).getTime()]);
    assert.ok(Math.abs(standing({ aim: 1, limit: null, every: "month" }, 0, to - 1).pace.gone - 100) < 0.01);
  }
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
