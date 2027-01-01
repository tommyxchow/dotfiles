import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";
import { empty, first, numbers } from "../../parts/tc-parts/made-up-numbers.js";
const {
  beganOn,
  fasterOn,
  NORMAL,
  fasterSays,
  fullName,
  lineOf,
  longestSays,
  mostWeeks,
  namesUnder,
  normalSays,
  readSays,
  usageOn,
  usageSays,
  waitsIn,
  waitsOn,
  waitsSay,
  whenSays,
} = await loadMod("../mods/tc-docs/analytics-says.js");

const NOW = new Date(2026, 11, 25, 16, 40).getTime(); // A Friday.
const week = (more = {}) => ({ ...numbers(NOW), ...more });
const usual = { low: 10, mid: 12, high: 14 };
const row = (id, value, stands, more) => ({ id, value, usual, stands, ...more });
const ships = (days, more = {}) => ({
  days,
  shipped: days.map((list) => list.length),
  mid: 40,
  before: 80,
  slowest: [],
  ...more,
});
const only = (i, list) => Array.from({ length: 7 }, (_, k) => (k === i ? list : []));

test("whether a week is normal is said of what's furthest from most weeks, and never when nothing is kept to go by", () => {
  const says = (...normal) => normalSays(week({ normal }));
  assert.equal(says(row("usage", 12, "usual"), row("shipped", 11, "usual")), "Yes, like most weeks.");
  assert.equal(
    says(row("usage", 20, "more"), row("shipped", 11, "usual"), row("wrong", 12, "usual")),
    "Not all of it: more usage. The rest is as usual.",
  );
  assert.equal(
    says(row("usage", 16, "more"), row("shipped", 2, "less"), row("live", 60, "more")),
    "No: less shipped, it took longer to go live and more usage.",
  );
  assert.equal(
    says(row("usage", 0, "less")),
    "No: less usage.",
    "one that has nothing of what most weeks have is off by the most there is",
  );
  const later = { usual: null, stands: null };
  assert.match(says(row("usage", 12, "usual"), { ...later, waits: "reading" }), /1 of 2/);
  assert.equal(
    says({ id: "shipped", value: 3, ...later, waits: new Date(2027, 0, 19).getTime() }),
    "That takes four weeks before this week to hold it against. There will be on Tuesday, January 19.",
  );
  assert.equal(
    says({ id: "usage", value: null, ...later, waits: "reading" }),
    "The weeks before are still being read, so there's nothing to hold it against yet.",
  );
  assert.equal(
    says({ id: "wrong", value: 1, ...later, waits: "few" }),
    "Too little happened in the weeks before to say.",
  );
});

test("a row ends with what most weeks had, or when there will be something", () => {
  assert.equal(mostWeeks(row("usage", 9, "less")), "$10 to $14");
  assert.equal(mostWeeks({ id: "wrong", usual: { low: 2, mid: 2, high: 2 } }), "2");
  assert.equal(mostWeeks({ id: "full", usual: null, waits: new Date(2027, 0, 19).getTime() }), "Ready on January 19");
  assert.equal(mostWeeks({ id: "full", usual: null, waits: "few" }), "Too few to say");
});

test("the usage says how much, by whom or where, and on which day", () => {
  const span = week();
  assert.match(
    usageSays(span, "who"),
    /^\$2,839 at API prices, more than half of it by workers\. The biggest day was Thursday\.$/,
  );
  assert.match(usageSays(span, "project"), /the biggest part in shop\. The most shipped in billing, \d+ of 612\.$/);
  const one = (values, more) => week({ usage: { parts: [{ id: "own", values }], projects: [], ...more } });
  assert.equal(usageSays(one([0, 0, 0, 0, 0, 0, 3]), "who"), "$3 at API prices. All of it was today.");
  assert.equal(usageSays(one([0, 0, 0, 0, 0, 0, 0]), "who"), "Nothing was used this week.");
  assert.match(
    usageSays(one([1, 2, 0, 0, 0, 0, 3], { unpriced: true }), "who"),
    /A model with no known price was used too/,
  );
  assert.equal(usageSays(first(NOW), "who"), "Claude Code's files are still being read, the newest first.");
  assert.equal(usageSays(empty(NOW), "who"), "Nothing was used this week.");
  assert.equal(usageOn(span, "who", 0), "$397: workers $212, helpers $96, HQ $71, your chats $18.");
  assert.equal(usageOn(one([0, 0.2, 0, 0, 0, 0, 3]), "who", 1), "Under $1.");
  assert.equal(usageOn(one([0, 0.2, 0, 0, 0, 0, 3]), "who", 0), "Nothing used.");
});

test("faster or slower is said against the stretch before, and only with enough to say it of", () => {
  const says = (days, more) => fasterSays(week({ ships: ships(days, more) })),
    many = only(2, [30, 40, 40, 50, 60]);
  assert.equal(
    says(many),
    "Yes. Half was live within 40m of asking, and within 1h 20m the week before. Press a dot to see where its time went.",
  );
  assert.match(says(many, { before: 30 }), /^No, slower\. /);
  assert.match(says(many, { before: 41 }), /^About the same\. /);
  assert.match(says(many, { before: 40 }), /, the same as the week before\./);
  assert.match(says(many, { before: null }), /The week before had too little to compare it with\./);
  assert.match(says(only(2, [40, 40])), /^Too few to say\. /);
  assert.equal(says(only(2, [])), "Nothing shipped this week.");
  assert.equal(
    says(only(2, []), { shipped: [0, 0, 1, 0, 0, 0, 0] }),
    "1 thing shipped, and when it began isn't known.",
  );
  const span = week({ ships: ships(only(2, [30, 40, 90]), { shipped: [0, 1, 3, 0, 0, 0, 0] }) });
  assert.equal(fasterOn(span, 0), "Nothing shipped.");
  assert.equal(fasterOn(span, 1), "1 shipped, with no known start.");
  assert.equal(fasterOn(span, 2), "3 shipped, half of them within 40m, where the line is. The slowest took 1h 30m.");
});

test("the longest step is named with what it takes, and the one that changed the most", () => {
  assert.equal(
    longestSays(week()),
    "Building, mostly 21m. Waiting to start went down from 30m to 17m. The thin line is the usual time.",
  );
  assert.equal(longestSays(first(NOW)), "Too few things shipped this week with all their times known.");
  const alone = week({ steps: { all: 20, parts: [{ id: "build-review", value: 20, usual: null }] } });
  assert.equal(longestSays(alone), "Building and review, mostly 20m.");
  const quick = week({ steps: { all: 1, parts: [{ id: "build-review", value: 0.4, usual: null }] } });
  assert.equal(longestSays(quick), "No step took as much as a minute.");
});

test("when agents wait is a stretch only when the numbers have one", () => {
  const says = (by, more) =>
    waitsSay(week({ normal: [], waits: { since: 0, rows: by.map((n) => [n, 0, 0, 0, 0, 0, 0]), ...more } }));
  assert.equal(says([0, 0, 0, 0, 0, 0, 0, 0, 90]), "Mostly from 12am to 2am. Sessions stood 1h 30m in all.");
  assert.match(says([10, 30, 40, 30, 10, 20, 20, 20, 20]), /^Mostly from 10am to 4pm\./);
  assert.match(says([20, 30, 40, 30, 20, 25, 25, 25, 25]), /^The most from 10am to 4pm\./);
  assert.match(says([20, 20, 20, 20, 20, 20, 20, 20, 20]), /^All through the day\./);
  assert.equal(says([0, 0, 0]), "They didn't: no session stood waiting for you this week.");
  assert.equal(
    says([0], { since: NOW - 86_400_000 }),
    "They didn't: no session stood waiting for you. It's counted since Thursday.",
  );
  assert.match(says([0], { since: null }), /is counted from now on/);
  assert.equal(waitsOn(week(), 1), "Sessions stood 3h 22m in all, the most from 12am to 2am: 1h 4m.");
  assert.equal(waitsOn(first(NOW), 1), "No session stood waiting.");
});

test("a month names its days by the date, and its line says month", () => {
  const month = numbers(NOW, 28);
  assert.equal(namesUnder(month)[0], "11/28");
  assert.equal(namesUnder(month).at(-1), "Today");
  assert.equal(namesUnder(week())[0], "Sat");
  assert.equal(fullName(week().days[0], week()), "Saturday, December 19");
  assert.equal(fullName(week().days[6], week()), "Today, December 25");
  assert.match(usageSays(month, "who"), /The biggest day was December \d+\.$/);
});

test("what's read so far never says all of it before it is", () => {
  assert.equal(readSays({ left: 1, all: 1000 }), "Reading what was used, 99% so far");
  assert.equal(readSays({ left: 0, all: 0 }), "Reading what was used, 0% so far");
});

test("one thing's time line starts each part where the last ended, and says from when to when it went", () => {
  const from = new Date(2026, 11, 23, 14, 10).getTime(),
    it = {
      from,
      to: from + 125 * 60_000,
      minutes: 125,
      parts: [
        ["start", 60],
        ["build-land", 65],
      ],
    };
  assert.deepEqual(
    lineOf(it).map(({ name, from, value }) => [name, from, value]),
    [
      ["Waiting to start", 0, 60],
      ["Building to live", 60, 65],
    ],
  );
  assert.deepEqual(lineOf({ minutes: 9, parts: [] }), [{ name: "Asked to live", kind: "work", from: 0, value: 9 }]);
  assert.equal(whenSays(it), "Wed 2:10pm to 4:15pm");
  assert.equal(whenSays({ ...it, to: from + 24 * 3_600_000 }), "Wed 2:10pm to Thu 2:10pm");
  assert.equal(whenSays({ ...it, to: from + 8 * 24 * 3_600_000 }), "December 23 2:10pm to December 31 2:10pm");
});

test("a count in the thousands has its comma, and a week of a month's its part", () => {
  assert.deepEqual([9, 7.25, 1440].map(NORMAL.wrong.says), ["9", "7.3", "1,440"]);
});

test("with waits in the list beside it, nobody says that nothing waited", () => {
  const waits = { since: NOW - 40 * 86_400_000, rows: Array.from({ length: 9 }, () => Array(7).fill(0)) },
    longest = [{ name: "Pick a look", minutes: 200 }];
  assert.equal(
    waitsSay({ ...week(), waits: { ...waits, longest } }),
    "No session stood waiting in these hours. The longest wait was 3h 20m.",
  );
  assert.equal(
    waitsSay({ ...week(), waits: { ...waits, since: null, longest } }),
    "The longest wait was 3h 20m. How long sessions stand waiting for you is counted from now on.",
  );
});

test("when something began is a day of the week only where no other day in the list has that name", () => {
  const at = (ago, hour = 9) => new Date(2026, 11, 25 - ago, hour, 10).getTime(),
    said = (ago, span = numbers(NOW)) => Object.values(beganOn(at(ago), span)).join(" ");
  assert.deepEqual(
    [0, 1, 6, 7].map((ago) => said(ago)),
    ["Today 9:10am", "Thursday 9:10am", "Saturday 9:10am", "December 18 9:10am"],
  );
  assert.equal(said(1, numbers(NOW, 28)), "December 24 9:10am");
});

test("completed waits say when they began even for unique names, unless the time wasn't kept", () => {
  const at = new Date(2026, 11, 24, 9, 10).getTime(),
    span = week({
      waits: {
        longest: [
          { name: "hq", from: at, minutes: 9 },
          { name: "nav", from: at, minutes: 8 },
          { name: "HQ", from: at - 86_400_000, minutes: 7 },
          { name: "HQ", minutes: 5 }, // From before an update, when that wasn't kept.
        ],
      },
    });
  assert.deepEqual(
    waitsIn(span, ({ name }) => name.toUpperCase()).map(({ began }) => began),
    ["Thursday at 9:10am", "Thursday at 9:10am", "Wednesday at 9:10am", undefined],
  );
});
