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

test("a sideways thumb follows the native area all the way across and goes away when the table fits", () => {
  const scroll = {
      viewport_size: () => ({ width: 300, height: 90 }),
      content_size: () => ({ width: 900, height: 90 }),
      offset: () => ({ x: 0, y: 0 }),
    },
    bar = () =>
      scrollBar(theme(), "table", scroll, { sideways: true })
        .map((el) => find(el, "table-thumb-at"))
        .find(Boolean);
  assert.ok(bar());
  const start = style(bar(), "left");
  scroll.offset = () => ({ x: 600, y: 0 });
  assert.equal(style(bar(), "left") + style(bar(), "w"), 300 - start);
  scroll.content_size = scroll.viewport_size;
  assert.ok(!bar());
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

test("a list says what's under its end on a line it fades into, and nothing once it's scrolled there or nothing is left to say", () => {
  const t = theme();
  const at = (y, says) => {
    let went = 0,
      stopped = 0;
    const [fade, strip] = scrollBar(t, "rows", listOf(150, 450, y), {
      fades: t.background,
      goesOn: { says, press: () => went++ },
    });
    strip.handlers.on_mouse_down({}, { stop_propagation: () => stopped++ });
    return { line: find(fade, "rows-goes-on"), under: find(fade, "rows-under"), pressed: [went, stopped] };
  };
  const { line, under, pressed } = at(0, () => "2 more");
  assert.deepEqual(pressed, [1, 1]);
  assert.equal(style(line, "top") + style(line, "h"), 150);
  assert.equal(style(under, "top") + style(under, "h"), style(line, "top"));
  const end = at(300, () => "2 more");
  assert.equal(end.line, null);
  assert.deepEqual(end.pressed, [0, 0], "then a press is the row's under it");
  const lit = scrollBar(t, "rows", listOf(150, 450, 0), {
    fades: t.background,
    goesOn: { says: () => "2 more" },
    lit: () => 120,
  })[0];
  assert.equal(find(lit, "rows-goes-on"), null, "it would lie over the light");
  const quiet = at(0, () => null);
  assert.equal(quiet.line, null);
  assert.equal(style(quiet.under, "top") + style(quiet.under, "h"), 150);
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
