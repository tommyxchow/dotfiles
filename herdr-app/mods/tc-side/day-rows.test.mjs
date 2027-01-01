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
async function rowsOf(lines) {
  const read = linesIn([lines.map((one) => JSON.stringify(one)).join("\n")]),
    log = { entries: entriesOf(read), asks: asksOf(read) },
    stories = await tellDay({ ...log, decisions: decisionsOf(log.entries) }, {}, cx, false);
  return dayRows(stories, { now: NOW, fill: 7 }).map(({ kind, title, entry }) => [kind, title || entry.title]);
}

test("with nothing yet today the last things show, however long ago, and none of what you decided", async () => {
  const ship = line("s", 4 * DAY, "shipped", "The menu opens", { by: "menu" });
  for (const ago of [60_000, DAY])
    assert.deepEqual(await rowsOf([ship, answer("a", ago, { pick: "a", says: "Yes" })]), [
      ["shipped", "The menu opens"],
    ]);
});

test("midnight and the first new entry keep seven recent stories in the sidebar", async () => {
  const { Sections } = await loadMod("tc-side/sections.js"),
    now = new Date(2027, 0, 1, 0, 2).getTime(),
    entries = Array.from({ length: 11 }, (_, i) => ({
      id: `s${i}`,
      by: `job-${i}`,
      title: `Change ${i}`,
      kind: "shipped",
      at: now - (i + 3) * 60_000,
    })),
    side = Object.create(Sections.prototype);
  const check = async (all, expected) => {
    side.log = { made: await tellDay({ entries: all, asks: [] }, {}, cx, false) };
    const rows = side.dayRows(now),
      { shown, more } = side.cut("activity", rows);
    assert.deepEqual(
      shown.map((r) => r.key),
      expected,
    );
    assert.equal(more, rows.length === 7 ? null : `Show ${rows.length - 7} more`);
    assert.deepEqual(
      dayRows(side.log.made, { now, fill: 5, most: 5 }).map((r) => r.key),
      expected.slice(0, 5),
    );
  };
  const fresh = entries.slice(0, 10).map((e, i) => ({ ...e, id: `n${i}`, by: `new-${i}`, at: now - i * 1000 }));
  await check(entries, ["s0", "s1", "s2", "s3", "s4", "s5", "s6"]);
  await check([fresh[0], ...entries], ["n0", "s0", "s1", "s2", "s3", "s4", "s5"]);
  await check(
    [fresh[0], ...entries.map((e, i) => ({ ...e, at: e.at - i * DAY }))],
    ["n0", "s0", "s1", "s2", "s3", "s4", "s5"],
  );
  await check([...fresh, ...entries], ["n0", "n1", "n2", "n3", "n4", "n5", "n6"]);
  assert.equal(side.dayRows(now).length, 10, "Show more has only today's remaining work");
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
