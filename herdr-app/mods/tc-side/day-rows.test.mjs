import test from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { allSays, dayRows, moreSays, tellDay } = await loadMod("tc-side/day-rows.js"),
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
    decisions = decisionsOf(log.entries),
    stories = await tellDay({ ...log, decisions }, () => null, cx, false);
  return dayRows(stories, decisions, { now: NOW, before }).map(({ kind, title, entry }) => [
    kind,
    title || entry.title,
  ]);
}

test("with nothing yet today the last things show, however long ago, and your own answers too", async () => {
  const ship = line("s", 4 * DAY, "shipped", "The menu opens", { by: "menu" });
  assert.deepEqual(await rowsOf([ship, answer("a", DAY, { pick: "a", says: "Yes" })]), [
    ["decided", "Question a?"],
    ["shipped", "The menu opens"],
  ]);
  const back = await rowsOf([ship, answer("b", 60_000, { back: true, note: "bigger" })]);
  assert.equal(back.length, 2, "one sent back today isn't decided, and leaves no empty heading");
});

test("a row of what went wrong is what still is, and not something fixed after it", () => {
  const wrong = (id, more) => ({ id, kind: "wrong", at: NOW - 60_000, title: id, ...more }),
    story = { day: "2026-12-24", at: NOW, kind: "wrong", asks: [], decisions: [] },
    [row] = dayRows([{ ...story, entries: [wrong("CI failed", { fixed: NOW }), wrong("Lost the backup")] }], [], {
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
