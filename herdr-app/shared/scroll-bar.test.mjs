// Where a scroll bar stands at both ends of its list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, loadMod, style, theme } from "../test/fake-host.mjs";

const { levelWith, thumbAt, scrollBar } = await loadMod("../shared/scroll-bar.js");
const listOf = (room, all, y) => ({
  viewport_size: () => ({ height: room, width: 300 }),
  content_size: () => ({ height: all }),
  offset: () => ({ y }),
});

test("a card list cuts only the end crossing a card, leaving its gaps soft and its resting ends clear", () => {
  const t = theme();
  const at = (y, end) => {
    const [fade] = scrollBar(t, "cards", listOf(150, 450, y), {
      fades: t.background,
      filled: (at) => at % 100 > 0 && at % 100 < 90,
    });
    return find(fade, `cards-${end}`);
  };
  assert.equal(at(0, "over"), null);
  assert.equal(style(at(20, "over"), "h"), 1);
  assert.ok(style(at(95, "over"), "h") > 1);
  assert.equal(style(at(95, "under"), "top"), 149);
  assert.equal(at(300, "under"), null);
});
// How far the bar is from the list's top at its start, and from its bottom at its end.
const gapsOf = (room, all, ends) => {
  const [over, under] = Array.isArray(ends) ? ends : [ends, ends],
    first = thumbAt(listOf(room, all, 0), ends),
    last = thumbAt(listOf(room, all, all - room), ends);
  return [over + first.top, room - (over + last.top + last.height)];
};

test("a bar is as far from its list's end as from its start, however long the list is", () => {
  for (const [room, all] of [
    [300, 310],
    [500, 900],
    [880, 24_000],
  ])
    for (const ends of [0, 4, 8]) {
      const [over, under] = gapsOf(room, all, ends);
      assert.ok(Math.abs(over - under) < 0.01, `${room} of ${all} with ${ends}: ${over} and ${under}`);
    }
});

test("one that's level with its cards starts at the first one's top and ends at the last one's foot", () => {
  const [over, under] = gapsOf(600, 2000, levelWith(0, 8)).map(Math.round);
  assert.deepEqual([over, under], [0, 8], "8 is the room under the last card");
  assert.equal(thumbAt(listOf(600, 600, 0), levelWith(0, 8)), null, "none for a list that fits");
});
