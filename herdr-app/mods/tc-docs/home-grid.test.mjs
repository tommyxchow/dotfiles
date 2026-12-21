import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { WEEKS, cardOf, countOf, firstMonday, strengths, weeksOf } = await loadMod("tc-docs/home-grid.js");
const NOW = new Date(2026, 11, 23, 15, 0).getTime(); // A Wednesday.
const at = (y, m, d) => new Date(y, m - 1, d).getTime();
const weeksWith = (counts) => weeksOf(Object.fromEntries(counts.map((n, i) => [`2026-12-${String(i + 1).padStart(2, "0")}`, { one: n }])), NOW);

test("it runs from a Monday to this week, whose days after today are still to come", () => {
  const weeks = weeksOf({}, NOW);
  assert.equal(weeks.length, WEEKS);
  assert.deepEqual([weeks[0].days[0].at, weeks[0].days[0].day], [firstMonday(NOW), "2026-09-07"]);
  assert.deepEqual(weeks.at(-1).days.map(({ day, is }) => `${day} ${is}`), ["2026-12-21 past", "2026-12-22 past", "2026-12-23 today", "2026-12-24 ahead", "2026-12-25 ahead", "2026-12-26 ahead", "2026-12-27 ahead"]);
});

test("each day has its own place all year, also where the clocks change", () => {
  for (let i = 0; i < 366; i++) {
    const now = new Date(2026, 0, 1 + i, 0, 30).getTime(), days = weeksOf({}, now).flatMap((week) => week.days);
    assert.equal(new Set(days.map(({ day }) => day)).size, WEEKS * 7);
    assert.equal(days.filter(({ is }) => is === "today").length, 1);
    assert.ok(days.every((one, n) => (new Date(one.at).getDay() + 6) % 7 === n % 7));
  }
});

test("a day adds up its repos, the most first, and a week adds up its days", () => {
  const weeks = weeksOf({ "2026-12-22": { site: 2, dotfiles: 1200, app: 2 }, "2026-12-23": { app: 1 }, "2026-12-26": { app: 9 }, "2026-09-06": { app: 9 } }, NOW), [, tuesday] = weeks.at(-1).days;
  assert.deepEqual([tuesday.count, tuesday.repos.map(([name]) => name)], [1204, ["dotfiles", "app", "site"]]);
  assert.equal(countOf(weeks.at(-1)), 1205, "a clock ahead of now doesn't fill days to come");
  assert.equal(weeks.reduce((sum, week) => sum + countOf(week), 0), 1205, "and the day before the first week isn't in it");
});

test("a month is named on the week it starts in, and the first week always has one", () => {
  const named = (now) => weeksOf({}, now).flatMap(({ month }, i) => (month ? [`${i} ${month}`] : []));
  assert.deepEqual(named(NOW), ["0 Sep", "3 Oct", "7 Nov", "12 Dec"]);
  assert.deepEqual(named(at(2027, 1, 1)), ["0 Sep", "2 Oct", "6 Nov", "11 Dec", "15 Jan"], "the week that ends in the new year");
  assert.deepEqual(named(at(2027, 2, 3)).slice(-2), ["10 Jan", "15 Feb"], "a month that starts on a Monday");
});

test("one huge day doesn't wash out the others, and more commits are never weaker", () => {
  const counts = [2, 4, 8, 16, 5000], strength = strengths(weeksWith(counts));
  assert.deepEqual(counts.map(strength), [1, 1, 2, 3, 4]);
  assert.equal(strength(0), 0);
});

test("the busiest day is the strongest when it's the only one, or no busier than the rest", () => {
  assert.equal(strengths(weeksWith([1]))(1), 4);
  assert.equal(strengths(weeksWith([3, 3, 3]))(3), 4);
  assert.deepEqual([1, 9].map(strengths(weeksWith([1, 1, 1, 1, 9]))), [1, 4]);
});

test("a day's card names its one repo in the line, and gives each of several a row", () => {
  const card = (repos, day = at(2026, 12, 19)) => cardOf({ at: day, repos, count: repos.reduce((sum, [, n]) => sum + n, 0) }, NOW), many = (n) => Array.from({ length: n }, (_, i) => [`r${i}`, 10 - i]);
  assert.deepEqual(card([["dotfiles", 1]]), { title: "Saturday, December 19", says: "1 commit in dotfiles", rows: [] });
  assert.deepEqual(card([["dotfiles", 1200], ["site", 4]]), { title: "Saturday, December 19", says: "1,204 commits in 2 repos", rows: [["dotfiles", "1,200"], ["site", "4"]] });
  assert.equal(card([]).says, "No commits");
  assert.equal(cardOf(weeksOf({}, NOW).at(-1).days[6], NOW).says, "Still to come");
  assert.deepEqual(card(many(5)).rows.at(-1), ["r4", "6"]);
  assert.deepEqual(card(many(6)).rows.slice(3), [["r3", "7"], ["2 more repos", "11"]]);
});

test("a card says the year only of a day in another one", () => {
  const title = (now) => cardOf({ at: at(2026, 12, 31), count: 0, repos: [] }, now).title;
  assert.deepEqual([title(NOW), title(at(2027, 1, 1))], ["Thursday, December 31", "Thursday, December 31, 2026"]);
});
