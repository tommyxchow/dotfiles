// Tests for holidays.js. Run: node --test herdr-app/shared/holidays.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import "../test/fake-host.mjs";

const { HOLIDAYS, LUNAR, holiday } = await import("./holidays.js"),
  { CHARACTERS } = await import("./figure.js"),
  { THINGS } = await import("./worn.js");
const at = (...date) => holiday(new Date(...date))?.name ?? null;

test("each holiday starts and ends at this computer's own midnight, wherever it is", () => {
  const was = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone; // By name, since on Windows deleting it later leaves the last one set.
  try {
    for (const zone of ["America/Los_Angeles", "America/New_York", "UTC", "Asia/Tokyo"]) {
      process.env.TZ = zone;
      for (const [name, first, last] of [
        ["New Year's", [2026, 11, 31], [2027, 0, 1]],
        ["Lunar New Year", [2027, 1, 5], [2027, 1, 6]],
        ["St. Patrick's Day", [2027, 2, 17], [2027, 2, 17]],
        ["The Fourth of July", [2027, 6, 4], [2027, 6, 4]],
        ["Halloween", [2027, 9, 31], [2027, 9, 31]],
        ["Thanksgiving", [2027, 10, 25], [2027, 10, 25]],
        ["Christmas", [2026, 11, 24], [2026, 11, 26]],
      ]) {
        const [y, m, d] = last;
        assert.deepEqual(
          [at(...first, 0, 0, -1), at(...first), at(...last, 23, 59, 59), at(y, m, d + 1)],
          [null, name, name, null],
          `${name} in ${zone}`,
        );
      }
      assert.deepEqual(
        [at(2026, 11, 31, 23, 59, 59), at(2027, 0, 1)],
        ["New Year's", "New Year's"],
        "one hat from the old year into the new",
      );
    }
  } finally {
    process.env.TZ = was;
  }
});

test("Thanksgiving is the fourth Thursday, whichever date that is", () => {
  const dates = Array.from({ length: 12 }, (_, i) => {
    const y = 2026 + i,
      days = Array.from({ length: 30 }, (_, d) => d + 1).filter((d) => at(y, 10, d) === "Thanksgiving");
    return days.join();
  });
  assert.deepEqual(dates, ["26", "25", "23", "22", "28", "27", "25", "24", "23", "22", "27", "26"]);
});

// Bun's own calendar agrees with the Observatory. Node's does but for the two years its new moon is minutes off. So this catches a mistyped date.
test("the lunar dates are the first of the first month", () => {
  const says = new Intl.DateTimeFormat("en-u-ca-chinese", { month: "numeric", day: "numeric", timeZone: "UTC" }),
    first = (y, m, d) =>
      says
        .format(new Date(Date.UTC(y, m - 1, d)))
        .replace(/\D+/g, "/")
        .replace(/^\/|\/$/g, "") === "1/1";
  for (const date of LUNAR) {
    const [y, m, d] = date.split("-").map(Number),
      off = { 2027: 1, 2030: -1 }[y] ?? 0;
    assert.ok(first(y, m, d) || first(y, m, d + off), date);
  }
});

test("every drawing is there, for each harness's character in each pose", () => {
  const poses = ["-nap", "-peek", "-cheer"],
    who = Object.values(CHARACTERS);
  const files = [
    ...who.flatMap(({ art, stands }) =>
      [...poses, "-waves", "-body", "-carries", "-legs-1", "-legs-2", ...(stands ? [""] : [])].map(
        (pose) => art + pose,
      ),
    ),
    ...HOLIDAYS.flatMap(({ is, wears = [] }) => [
      ...wears.map(({ art }) => art),
      ...(is ? who.flatMap(({ art }) => ["", ...poses].map((pose) => `${art}-${is}${pose}`)) : []),
      ...(is ? THINGS.map((thing) => `animal-${thing}-${is}`) : []),
    ]),
  ];
  assert.deepEqual(
    files.filter((name) => !existsSync(new URL(`../mods/tc-docs/${name}.svg`, import.meta.url))),
    [],
  );
});
