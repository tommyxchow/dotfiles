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

test("the last frame after closing a doc has no thumb on its released scroll", () => {
  const scroll = listOf(300, 900, 120);
  assert.ok(thumbAt(scroll));
  scroll.viewport_size = () => {
    throw new TypeError("this scroll handle has been released");
  };
  assert.equal(thumbAt(scroll), null);
  scroll.viewport_size = () => {
    throw new Error("unrelated error");
  };
  assert.throws(() => thumbAt(scroll), /unrelated error/);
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

test("a wide table's bar follows its visible edges as its two margins scroll out and in", () => {
  for (const [room, edge, table] of [
    [600, 24, 1440],
    [1128, 224, 1440],
    [1440, 56, 2160],
    [1128, 224, 24_000],
  ]) {
    let x = 0;
    const all = table + edge * 2,
      most = all - room,
      scroll = {
        viewport_size: () => ({ width: room, height: 100 }),
        content_size: () => ({ width: all, height: 100 }),
        offset: () => ({ x, y: 0 }),
      };
    for (x of [0, edge / 2, edge, most / 2, most - edge, most - edge / 2, most]) {
      const bars = scrollBar(theme(), "orders", scroll, { sideways: true, table: { edge, room, width: table } }),
        thumb = bars.map((el) => find(el, "orders-thumb-at")).find(Boolean),
        start = style(thumb, "left"),
        end = start + style(thumb, "w");
      assert.ok(start >= Math.max(0, edge - x) + 4);
      assert.ok(end <= room - Math.max(0, edge - (most - x)) - 4 + 0.01);
      assert.ok(style(thumb, "w") >= 40, "even a very long table leaves enough to grab");
      if (x === 0) assert.equal(start, edge + 4);
      if (x === most) assert.ok(Math.abs(end - (room - edge - 4)) < 0.01);
      if (x === most / 2 && table === 1440) {
        assert.equal(style(thumb, "w"), thumbAt(scroll, 0, true).height, "the full pane in the middle");
      }
    }
  }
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

test("the fade at a list's end starts under the last row that's all there, and is none where that ends at the edge", () => {
  const t = theme(),
    under = (ends) => {
      const [fade] = scrollBar(t, "rows", listOf(150, 450, 0), { fades: t.background, whole: () => ends }),
        el = find(fade, "rows-under");
      return el && [style(el, "top"), style(el, "h")];
    };
  assert.deepEqual(under(0), [128, 22]);
  assert.deepEqual(under(100), [128, 22], "one that ends before it changes nothing");
  assert.deepEqual(under(140), [140, 10]);
  assert.equal(under(150), null);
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
