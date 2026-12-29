import test from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { allSays, dayRows, moreSays, tellDay } = await loadMod("../shared/day-rows.js"),
  { asksOf, entriesOf, linesIn } = await loadMod("../shared/activity.js"),
  { decisionsOf } = await loadMod("../shared/stories.js");

const NOW = new Date(2026, 11, 24, 12).getTime(),
  DAY = 86_400_000;
const cx = { sleep: async () => {} }; // Only a slow computer gets to it.
const line = (id, ago, kind, title, more = {}) => ({ id, at: new Date(NOW - ago).toISOString(), kind, title, ...more });
const answer = (id, ago, more) =>
  line(id, ago, "decided", `Question ${id}?`, {
    by: "nav",
    answers: [{ id: "9", key: id, title: `Question ${id}?`, ...more }],
  });
async function rowsOf(lines, before = 3) {
  const read = linesIn([lines.map((one) => JSON.stringify(one)).join("\n")]),
    log = { entries: entriesOf(read), asks: asksOf(read) },
    stories = await tellDay({ ...log, decisions: decisionsOf(log.entries) }, {}, cx, false);
  return dayRows(stories, { now: NOW, before }).map(({ kind, title, entry }) => [kind, title || entry.title]);
}

test("with nothing yet today the last things show, however long ago, and none of what you decided", async () => {
  const ship = line("s", 4 * DAY, "shipped", "The menu opens", { by: "menu" });
  for (const ago of [60_000, DAY])
    assert.deepEqual(await rowsOf([ship, answer("a", ago, { pick: "a", says: "Yes" })]), [
      ["shipped", "The menu opens"],
    ]);
});

test("a session's row has neither the icon nor the time of what you decided in it", async () => {
  const ci = { ...line("w", 60 * 60_000, "wrong", "CI failed", { by: "nav" }), fixed: NOW - 30 * 60_000 },
    ship = line("s", 50 * 60_000, "shipped", "The menu opens", { by: "menu" }),
    picked = (by) => ({ ...answer(by, 10 * 60_000, { pick: "a", says: "Yes" }), by }),
    entries = [ci, ship].map((one) => ({ ...one, at: Date.parse(one.at) })),
    decisions = decisionsOf(
      entriesOf(linesIn([[picked("nav"), picked("menu")].map((one) => JSON.stringify(one)).join("\n")])),
    );
  assert.equal(decisions.length, 2);
  const stories = await tellDay({ entries, asks: [], decisions }, {}, cx, false);
  assert.deepEqual(
    dayRows(stories, { now: NOW }).map(({ kind, at }) => [kind, (NOW - at) / 60_000]),
    [
      ["shipped", 50],
      ["wrong", 60],
    ],
  );
  assert.deepEqual(
    dayRows(stories, { now: NOW, most: 1 }).map(({ entry }) => entry.id),
    ["s"],
    "a short list takes the newest work",
  );
});

test("a row of what went wrong is what still is, and not something fixed after it", () => {
  const wrong = (id, more) => ({ id, kind: "wrong", at: NOW - 60_000, title: id, ...more }),
    story = { day: "2026-12-24", at: NOW, kind: "wrong", asks: [], decisions: [] },
    [row] = dayRows([{ ...story, entries: [wrong("CI failed", { fixed: NOW }), wrong("Lost the backup")] }], {
      now: NOW,
    });
  assert.equal(row.entry.title, "Lost the backup");
});

test("beside a title stands all its work comes to, and over the others' list how many more they are", () => {
  const one = (kind, change = "feat: a dot") => ({ kind, change });
  assert.equal(allSays([one("shipped")]), "");
  assert.equal(allSays([one("shipped"), one("shipped"), one("shipped")]), "3 changes");
  assert.equal(allSays([one("shipped"), one("wrong")]), "");
  assert.equal(allSays([one("shipped"), one("shipped"), one("wrong")]), "2 changes");
  assert.equal(moreSays([one("shipped", "fix: a dot"), one("shipped", "fix: a line")]), "2 more fixes");
});
