// Run: node --test herdr-app/shared/stays-down.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, kids, loadMod, style } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";
import { ScrollHandle, v_flex } from "../test/fake-modules/gpui-base.mjs";
const { down, isOnItsWay, staysDown } = await loadMod("../shared/stays-down.js");

const at = (y) => Object.assign(ScrollHandle.new(), { y, viewport: 600, content: 3000 }),
  fresh = () => Object.assign(ScrollHandle.new(), { viewport: 0 }),
  drawn = (scroll) => v_flex().children(down(scroll)),
  shift = (list) => style(kids(list)[1], "mt");

test("a list you'd scrolled is drawn at its place at once, and Herdr's own scroll takes over in the next frame", () => {
  const scroll = fresh();
  staysDown(scroll, at(1200));
  assert.deepEqual([scroll.offset().y, scroll.viewport_size().height, scroll.content_size().height], [1200, 600, 3000]);

  const first = drawn(scroll);
  assert.equal(shift(first), -1200, "Herdr still has it at its top");
  assert.deepEqual(scroll.scrolledTo, [0]);
  const goal = find(first, "stays-down");
  assert.deepEqual([style(goal, "top"), style(goal, "h")], [1200, 600]);
  let draws = 0;
  const cx = { notify: () => draws++ };
  goal.handlers.on_size_change({}, cx);
  assert.equal(draws, 1, "drawn again before the next frame, where the scroll lands");

  assert.equal(scroll.offset().y, 1200);
  scroll.content = 4200;
  assert.equal(scroll.content_size().height, 3000, "Herdr counts the shift in");
  const second = drawn(scroll);
  assert.equal(shift(second), 0);
  assert.equal(find(second, "stays-down"), null, "a box of another name says its size too");
  find(second, "stays-down-lands").handlers.on_size_change({}, cx);
  assert.equal(draws, 2, "and once more, which takes the box out");
  assert.deepEqual(scroll.scrolledTo, [0], "asked for once");

  Object.assign(scroll, { y: 1200, viewport: 600, content: 3100 });
  assert.deepEqual(down(scroll), []);
  scroll.y = 40;
  assert.equal(scroll.offset().y, 40, "from there on it's the list's own");
});

test("a list at its top, one that never showed, and one Herdr let go of start as any other", () => {
  const gone = at(300);
  gone.offset = () => {
    throw new Error("this scroll handle has been released");
  };
  for (const was of [at(0), { ...fresh(), y: 5 }, gone, undefined]) {
    const scroll = fresh();
    staysDown(scroll, was);
    assert.equal(scroll.offset().y, 0);
    assert.deepEqual(down(scroll), []);
  }
});

test("a correction while the last one lands draws from the actual scroll and lets it go once", () => {
  const scroll = at(800),
    native = scroll.offset;
  staysDown(scroll, at(830));
  drawn(scroll);
  staysDown(scroll, at(860));
  const combined = drawn(scroll);
  assert.equal(shift(combined), -60, "before the first size report the whole shift still applies");
  find(combined, "stays-down").handlers.on_size_change({}, { notify() {} });
  assert.equal(shift(drawn(scroll)), 0);
  scroll.y = 860;
  assert.deepEqual(down(scroll), []);
  assert.equal(scroll.offset, native);
});

for (const target of [860, 800]) {
  test(`a scroll already due this frame follows the new destination ${target} without another request`, () => {
    const scroll = at(800);
    staysDown(scroll, at(830));
    const first = find(drawn(scroll), "stays-down");
    first.handlers.on_size_change({}, { notify() {} });
    staysDown(scroll, at(target));
    const landing = drawn(scroll);
    assert.deepEqual(scroll.scrolledTo, [0], "a second request would scroll to the top after the goal disappears");
    assert.equal(shift(landing), 0, "Herdr is already applying the scroll in this frame");
    assert.equal(style(find(landing, "stays-down-lands"), "top"), target);
  });
}

for (const target of [860, 800]) {
  test(`an earlier scroll landing at 830 still takes the reader to ${target}`, () => {
    const scroll = at(800),
      native = scroll.offset;
    staysDown(scroll, at(830));
    drawn(scroll);
    staysDown(scroll, at(target));
    scroll.y = 830;
    assert.equal(scroll.offset().y, target);
    assert.equal(shift(drawn(scroll)), 830 - target);
    assert.deepEqual(scroll.scrolledTo, [0, 0]);
    scroll.y = target;
    assert.deepEqual(down(scroll), []);
    assert.equal(scroll.offset, native);
  });
}

test("an unrelated scroll while two corrections are pending is the reader's own", () => {
  const scroll = at(800);
  staysDown(scroll, at(830));
  drawn(scroll);
  staysDown(scroll, at(860));
  scroll.y = 817;
  assert.equal(scroll.offset().y, 817);
  assert.deepEqual(down(scroll), []);
});

test("a copy nobody saw hands on the place it was still to go to", () => {
  const unseen = fresh(),
    next = fresh();
  staysDown(unseen, at(700));
  staysDown(next, unseen);
  assert.equal(next.offset().y, 700);
});

test("one that can't get there, as when the list came out short, is where it is after a second", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e6 });
  const scroll = fresh();
  staysDown(scroll, at(700));
  find(drawn(scroll), "stays-down").handlers.on_size_change({}, { notify() {} });
  drawn(scroll);
  assert.equal(scroll.offset().y, 700);
  t.mock.timers.tick(1000);
  assert.equal(scroll.offset().y, 0);
});

test("a first draw that Herdr cut off counts for nothing, however long ago it was", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1e6 });
  const scroll = fresh();
  staysDown(scroll, at(700));
  drawn(scroll);
  t.mock.timers.tick(5000);
  assert.equal(shift(drawn(scroll)), -700);
  assert.equal(scroll.offset().y, 700);
});

test("a list that's asked to go somewhere goes there, and isn't taken back later", () => {
  const scroll = fresh(),
    anchor = div().id("scroll-anchor");
  staysDown(scroll, at(700));
  assert.deepEqual(down(scroll, anchor), [anchor]);
  assert.equal(isOnItsWay(scroll), false);
  assert.equal(scroll.offset().y, 0);
  assert.deepEqual(down(scroll), []);
});
