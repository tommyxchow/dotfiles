import assert from "node:assert/strict";
import { test } from "node:test";
import { RANGES, daysIn, rangeAsked, rangeName } from "./range-days.js";

const NOW = new Date(2026, 11, 28, 18).getTime(),
  asked = (...words) => {
    const its = rangeAsked(words, NOW);
    return its && `${its.from} ${its.to}`;
  };

test("a week, a month, one day and two dates are all days from and to", () => {
  assert.equal(asked(), "2026-12-22 2026-12-28");
  assert.equal(asked("week"), "2026-12-22 2026-12-28");
  assert.equal(asked("last-week"), "2026-12-15 2026-12-21");
  assert.equal(
    asked("month"),
    "2026-11-29 2026-12-28",
    "thirty days, since the calendar's would be one day on the first",
  );
  assert.equal(asked("last-month"), "2026-11-01 2026-11-30");
  assert.equal(asked("2026-02"), "2026-02-01 2026-02-28");
  assert.equal(asked("2026-12-22"), "2026-12-22 2026-12-22");
  assert.equal(asked("2026-12-22", "2026-12-03"), "2026-12-03 2026-12-22", "the later one can come first");
  for (const { id } of RANGES) assert.ok(asked(id), id);
});

test("no days are ahead of today, and words that are no days are none", () => {
  assert.equal(asked("2026-12-22", "2027-01-05"), "2026-12-22 2026-12-28");
  assert.equal(asked("2026-12"), "2026-12-01 2026-12-28");
  for (const words of [
    ["2027-01-05"],
    ["2027-01"],
    ["2026-02-30"],
    ["2026-13"],
    ["soon"],
    ["toString"],
    ["week", "week"],
  ])
    assert.equal(asked(...words), null, words.join(" "));
  assert.equal(asked("2026-12-01", "2026-12-02", "2026-12-03"), null);
});

test("days are called as short as they can be", () => {
  const name = (from, to) => rangeName(from, to, NOW);
  assert.equal(name("2026-12-22", "2026-12-22"), "Tuesday, December 22");
  assert.equal(name("2026-12-22", "2026-12-28"), "December 22 to 28");
  assert.equal(name("2026-11-30", "2026-12-06"), "November 30 to December 6");
  assert.equal(name("2026-11-01", "2026-11-30"), "November 2026");
  assert.equal(name("2025-12-29", "2026-01-04"), "December 29, 2025 to January 4, 2026");
  assert.equal(name("2025-12-01", "2025-12-04"), "December 1 to 4, 2025");
});

test("the day the clocks change on is one day", () => {
  assert.equal(daysIn("2026-10-20", "2026-11-05").length, 17);
  assert.equal(daysIn("2026-03-01", "2026-03-31").length, 31);
});
