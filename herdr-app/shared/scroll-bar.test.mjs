import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style } from "../test/fake-host.mjs";

const { barRoom, scrollBar, thumbAt } = await loadMod("../shared/scroll-bar.js");
const { div } = await import("gpui-kit"), { Motion } = await import("./motion.js");
const { ScrollHandle } = await import("gpui-base");
const { theme } = await import("herdr");

const at = (y, content = 800) => Object.assign(ScrollHandle.new(), { y, viewport: 300, content });

test("the bar is as long as the part that shows, and goes from one end of the list to the other", () => {
  assert.deepEqual(thumbAt(at(0)), { top: 4, height: 104.5 });
  const { top, height } = thumbAt(at(500));
  assert.equal(top + height, 296, "4px short of the end, as at the top");
  assert.ok(thumbAt(at(250)).top > 90 && thumbAt(at(250)).top < 110);
});

test("a very long list keeps a bar long enough to press, and one that fits has none", () => {
  assert.equal(thumbAt(at(0, 90000)).height, 40);
  assert.equal(thumbAt(at(89700, 90000)).top, 256);
  assert.deepEqual([thumbAt(at(0, 300)), thumbAt(at(0, 0))], [null, null]);
  assert.ok(thumbAt(at(900)).top + thumbAt(at(900)).height <= 296, "a list that just got shorter doesn't push it out");
});

test("in a list that runs to a box's round corners, the bar keeps in from both ends", () => {
  const ends = 4, from = thumbAt(at(0), ends), to = thumbAt(at(500), ends);
  assert.deepEqual([ends + from.top, 300 - ends - (to.top + to.height)], [8, 8]);
  assert.deepEqual(["top", "bottom"].map((edge) => style(find(div().children(scrollBar(theme(), "rows", at(0), { ends })), "rows-bar"), edge)), [ends, ends]);
});

test("Herdr's own bar stays under ours to take the drags, and carries the list's name", () => {
  const root = div().children(scrollBar(theme(), "rows", at(0)));
  assert.equal(findAll(root, (n) => n.kind === "scrollbar" && n.arg === "rows").length, 1);
  assert.ok(find(root, "rows-bar") && find(root, "rows-bar-held"));
});

test("the rows of a menu make room for the bar only while there is one, with one more draw where the last layout was wrong", () => {
  assert.deepEqual([barRoom(theme(), at(0)), barRoom(theme(), at(0, 300))], [4, 0]);
  const waits = [], cx = { timer: { after: (_ms, fn) => waits.push(fn) }, spawn() {} }, scroll = at(0, 300), t = new Motion().on(theme(), cx);
  let draws = 0;
  const after = () => { waits.splice(0).forEach((fn) => fn({ notify: () => { draws++; } })); return draws; };
  barRoom(t, scroll); assert.equal(after(), 0);
  barRoom(t, scroll); scroll.content = 800; assert.equal(after(), 1);
});

test("at rest the bar stays clear of rows that end 8px in, and it's wider with the pointer on it", () => {
  const root = div().children(scrollBar(theme(), "rows", at(0))), place = findAll(root, (n) => style(n, "rounded")).map((n) => [style(n, "right"), style(n, "w")]);
  assert.deepEqual(place, [[2, 4], [1, 6], [1, 6]]);
  assert.ok(place.every(([right, wide]) => right + wide < 8));
});

test("the wide bar comes and goes without a draw of the view, which would draw all its rows", () => {
  const motion = new Motion(), scroll = at(0), draw = (open = true) => motion.drawing(null, () => { const t = motion.on(theme(), null); return div().children(open ? scrollBar(t, "rows", scroll) : []); }), shown = () => style(find(draw(), "rows-wide-at"), "opacity");
  const cx = { notify() { assert.fail("drew the view"); } }, hover = (on) => find(draw(), "rows-bar-on").handlers.on_hover(on, cx);
  assert.equal(shown(), 0);
  hover(true); assert.equal(shown(), 1);
  hover(false); assert.equal(shown(), 0);
  hover(true); draw(false); draw(false);
  assert.equal(shown(), 0, "a list closed with the pointer on its bar opens again with it thin");
});

test("between a card's round corners, the bar Herdr drags is as long as the one that shows", () => {
  const ends = 4, scroll = at(0), bar = findAll(div().children(scrollBar(theme(), "rows", scroll, { ends })), (n) => n.kind === "scrollbar")[0];
  const run = 300 - 2 * ends, [, all] = style(bar, "scroll_size");
  assert.equal(all - run, 500, "it scrolls as far as the list does");
  assert.equal(thumbAt(scroll, ends).height, (run * run) / all - 8);
});
