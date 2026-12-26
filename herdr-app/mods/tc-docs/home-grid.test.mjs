import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { WEEKS, countOf, firstMonday, weeksOf } = await loadMod("tc-docs/home-grid.js");
const NOW = new Date(2026, 11, 23, 15, 0).getTime(); // A Wednesday.
const at = (y, m, d) => new Date(y, m - 1, d).getTime();

test("it runs from a Monday to this week, whose days after today are still to come", () => {
  const weeks = weeksOf({}, NOW);
  assert.equal(weeks.length, WEEKS);
  assert.deepEqual([weeks[0].days[0].at, weeks[0].days[0].day], [firstMonday(NOW), "2026-09-07"]);
  assert.deepEqual(
    weeks.at(-1).days.map(({ day, is }) => `${day} ${is}`),
    [
      "2026-12-21 past",
      "2026-12-22 past",
      "2026-12-23 today",
      "2026-12-24 ahead",
      "2026-12-25 ahead",
      "2026-12-26 ahead",
      "2026-12-27 ahead",
    ],
  );
});

test("each day has its own place all year, also where the clocks change", () => {
  for (let i = 0; i < 366; i++) {
    const now = new Date(2026, 0, 1 + i, 0, 30).getTime(),
      days = weeksOf({}, now).flatMap((week) => week.days);
    assert.equal(new Set(days.map(({ day }) => day)).size, WEEKS * 7);
    assert.equal(days.filter(({ is }) => is === "today").length, 1);
    assert.ok(days.every((one, n) => (new Date(one.at).getDay() + 6) % 7 === n % 7));
  }
});

test("a day adds up its repos, the most first, and a week adds up its days", () => {
  const weeks = weeksOf(
      {
        "2026-12-22": { site: 2, dotfiles: 1200, app: 2 },
        "2026-12-23": { app: 1 },
        "2026-12-26": { app: 9 },
        "2026-09-06": { app: 9 },
      },
      NOW,
    ),
    [, tuesday] = weeks.at(-1).days;
  assert.deepEqual([tuesday.count, tuesday.repos.map(([name]) => name)], [1204, ["dotfiles", "app", "site"]]);
  assert.equal(countOf(weeks.at(-1)), 1205, "a clock ahead of now doesn't fill days to come");
  assert.equal(
    weeks.reduce((sum, week) => sum + countOf(week), 0),
    1205,
    "and the day before the first week isn't in it",
  );
});

test("the weeks are worked out once for each reading and day", () => {
  const days = { "2026-12-23": { shop: 2 } },
    weeks = weeksOf(days, NOW);
  assert.equal(weeksOf(days, NOW + 60_000), weeks);
  assert.notEqual(weeksOf(days, NOW + 86_400_000), weeks);
  assert.notEqual(weeksOf({ ...days }, NOW), weeks);
});
