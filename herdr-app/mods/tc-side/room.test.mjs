import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { leastTall, shares } = await loadMod("tc-side/room.js"),
  { ROW } = await loadMod("../shared/look.js");
const list = (id, many, least = 5, tall = ROW) => ({ id, least, rows: Array(many).fill(tall) });
// How many rows of a list are in sight with so many of them its share, and how tall that is with the button for the rest.
const seen = ({ rows }, most) => (rows.length <= most + 1 ? rows.length : most),
  tall = ({ rows }, most) => {
    const shown = seen({ rows }, most);
    return rows.slice(0, shown).reduce((all, one) => all + one, shown < rows.length ? ROW : 0);
  };

test("two long lists share the room evenly, and one that needs less leaves the rest to the other", () => {
  const prs = list("prs", 24),
    activity = list("activity", 90, 7);
  const even = shares([prs, activity], 30 * ROW);
  assert.deepEqual([even.prs, even.activity], [14, 14]);
  const short = shares([list("prs", 3), activity], 30 * ROW);
  assert.equal(seen(list("prs", 3), short.prs), 3);
  assert.equal(short.activity, 30 - 3 - 1);
});

test("in too little room each keeps its least, and never holds back just one row", () => {
  const lists = [list("prs", 24), list("folder", 6), list("activity", 90, 7)],
    none = shares(lists, 0);
  assert.deepEqual([none.prs, none.activity], [5, 7]);
  assert.equal(seen(lists[1], none.folder), 6, "the button for the sixth would take its room");
  assert.deepEqual(lists.map(leastTall), [6 * ROW, 6 * ROW, 8 * ROW]);
});

test("whatever the lists are, what shows fits the room, and no more than a row of it is left while one has more to show", () => {
  for (const room of [560, 700, 811, 1000, 1470, 2100])
    for (const [prs, activity, folder, high] of [
      [24, 90, 3, ROW],
      [24, 30, 12, ROW],
      [6, 90, 7, 54],
      [40, 8, 9, 54],
      [1, 90, 24, 64],
    ]) {
      const lists = [list("prs", prs), list("folder", folder, 5, high), list("activity", activity, 7)],
        share = shares(lists, room),
        used = lists.reduce((all, one) => all + tall(one, share[one.id]), 0),
        least = lists.reduce((all, one) => all + leastTall(one), 0),
        why = `${[room, prs, activity, folder, high]}`;
      assert.ok(used <= Math.max(room, least), why);
      if (least <= room && lists.some((one) => seen(one, share[one.id]) < one.rows.length))
        assert.ok(room - used < high + ROW, `${why}: ${room - used} left`);
    }
});

test("a row more in a list that shows them all is in sight before the room is shared again", () => {
  const lists = (prs) => [list("prs", prs), list("activity", 90, 7)],
    before = shares(lists(9), 30 * ROW);
  assert.equal(seen(list("prs", 10), before.prs), 10);
});
