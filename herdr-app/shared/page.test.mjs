import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { partsOf, lettersOf, captionOf, drawOrder, Glide, Pieces } = await loadMod("../shared/page.js");

test("a picture's caption is its alt text, unless that says nothing new", () => {
  const caption = (alt, { heading = "The menu", src = "docs/shot.png", width = 1600 } = {}) => captionOf([{ kind: "h2", text: heading }, { kind: "text", text: "Text." }, { kind: "image", alt, src }], 2, { width, height: 900 });
  assert.equal(caption("The menu, **before** and after"), "The menu, before and after");
  assert.deepEqual([caption("The menu"), caption("A screenshot of the menu."), caption("shot"), caption("docs-home", { src: "a\\docs-home.png" }), caption("")], [null, null, null, null, null]);
  assert.equal(caption("Build passing", { width: 90 }), null, "a badge");
  assert.equal(captionOf([{ kind: "image", alt: "The menu", src: "a.png" }], 0, { width: 800, height: 400 }), "The menu", "with no heading over it");
  assert.equal(captionOf([{ kind: "image", alt: "The menu", src: "a.svg" }], 0, null), "The menu", "an SVG, whose size isn't read");
});

test("a line can break where Herdr breaks one, tried mark by mark in it", () => {
  const broken = (text) => partsOf(text).join("|");
  assert.equal(broken("Fix sign-in, tc-docs/main.js and a_b.c:d"), "Fix |sign-|in, |tc-|docs/|main.js |and |a_b.c:d");
  assert.equal(broken("On 2026-12-21 at 1/2 (really) what?yes a--b"), "On |2026-12-21 |at |1/2 |(really) |what?|yes |a--|b");
  assert.equal(broken("a…b 漢字 now 😀ok"), "a…|b |漢|字 |now |😀|ok");
});

// A scroll area that moves a frame after it's asked to, as Herdr's does, and a clock that a sleep moves.
function gliding(t, { from = 0, content = 9000, every = 1 } = {}) {
  t.mock.timers.enable({ apis: ["Date"] });
  const glide = new Glide(), seen = [], frames = [], tops = [0, 100, 5000, 8900];
  let y = from, slept = 0, asked = null, during = null;
  const scroll = { offset: () => ({ y }), viewport_size: () => ({ height: 400 }), content_size: () => ({ height: content }), scroll_to_item: (i) => { asked = i; } };
  const frame = () => { const drawn = glide.anchor(scroll); if (asked === null) return; y = asked === 9 ? (drawn?.top ?? 0) : tops[asked]; asked = null; seen.push(y); };
  const cx = { notify() {}, sleep: async (ms) => { t.mock.timers.tick(ms); if (++slept % every === 0) frame(); frames.push(ms); during?.(frames.length); } };
  return { glide, seen, tops, sleep: cx.sleep, to: (at) => glide.to(scroll, () => ({ item: 9, tops, at }), cx), at: () => y, scroll, during: (fn) => { during = fn; }, took: () => frames.reduce((sum, ms) => sum + ms, 0) };
}

test("a jump slides there, slowing down, and sooner to a near place than a far one", async (t) => {
  const g = gliding(t);
  await g.to(1);
  const near = g.took();
  assert.equal(g.at(), 100);
  await g.to(2);
  const far = g.took() - near, ways = g.seen.slice(g.seen.indexOf(100)).filter((y, i, all) => y !== all[i - 1]).map((y, i, all) => all[i + 1] - y).slice(0, -1);
  assert.equal(g.at(), 5000);
  assert.ok(near < far && far <= 260, `${near} and ${far}`);
  assert.ok(ways.length > 5 && ways.every((way, i) => way > 0 && (i < 2 || way <= ways[i - 1])), ways.join());
  assert.deepEqual([g.glide.goal, g.glide.anchor(g.scroll)], [null, null], "nothing is left in the page");
  await g.to(3);
  assert.equal(g.at(), 8600, "the last place it can go");
  await g.to(0);
  assert.equal(g.at(), 0);
});

test("a jump follows a place that moves, and one to where it is goes nowhere", async (t) => {
  const g = gliding(t);
  g.during((n) => { if (n === 5) g.tops[2] = 6000; });
  await g.to(2);
  assert.equal(g.at(), 6000);
  g.seen.length = 0;
  await g.to(2);
  assert.ok(g.seen.every((y) => y === 6000));
});

test("a clock set back in the middle of a jump ends it, instead of keeping it going", async (t) => {
  const g = gliding(t);
  g.during((n) => { if (n === 5) t.mock.timers.setTime(Date.now() - 86400000); if (n > 1000) throw new Error("It never ends."); });
  t.mock.timers.setTime(2 * 86400000);
  await g.to(2);
  assert.equal(g.at(), 5000);
});

test("a wheel or a key stops a jump where it has got to, not at the top", async (t) => {
  const g = gliding(t, { from: 5000 });
  g.during((n) => { if (n === 5) g.glide.stop(); });
  await g.to(1);
  const stopped = g.at();
  assert.ok(stopped < 5000 && stopped > 100, `${stopped}`);
  assert.equal(g.glide.anchor(g.scroll), null);
  g.during(null);
  await g.to(1);
  assert.equal(g.at(), 100, "and the next one goes on from there");
});

test("a second jump takes over from the first", async (t) => {
  const g = gliding(t);
  let second = null;
  g.during((n) => { if (n === 4) second = g.to(1); });
  await g.to(2);
  await second;
  assert.equal(g.at(), 100);
});

test("a jump lands where the window draws slower than it's stepped, and one to where it already is stays", async (t) => {
  for (const every of [2, 3, 4, 5]) for (const at of [1, 2, 0]) {
    const g = gliding(t, { every, from: at ? 0 : 5000 });
    await g.to(at); await g.to(at);
    assert.equal(g.at(), g.tops[at], `a draw every ${every} steps`);
    t.mock.timers.reset();
  }
});

test("a jump whose place is taken away on the way stops there, not at the top", async (t) => {
  // An area asked for a child it hasn't got goes to the top, and a save takes some away with a step still to land.
  for (const every of [1, 2, 3, 4]) {
    const g = gliding(t, { every });
    let n = 0, cut = false;
    await g.glide.to(g.scroll, () => (++n < 8 ? { item: 9, tops: g.tops, at: 2 } : { item: 9, tops: g.tops, at: (cut = true, null) }), { notify() {}, sleep: async (ms) => g.sleep(ms) });
    assert.ok(cut && g.glide.goal === null);
    assert.ok(g.at() > 1000 && g.at() < 5000, `${g.at()} with a draw every ${every} steps`);
    t.mock.timers.reset();
  }
});

test("a jump whose page goes away stops", async (t) => {
  const g = gliding(t);
  let n = 0;
  await g.glide.to(g.scroll, () => (++n < 6 ? { item: 9, tops: g.tops, at: 2 } : null), { notify() {}, sleep: async (ms) => t.mock.timers.tick(ms) });
  assert.equal(g.glide.goal, null);
});

test("a page draws what's on screen, then what was never measured, then what's nearest", () => {
  const heights = Array(10).fill(100); heights[8] = undefined;
  assert.deepEqual(drawOrder(heights, [310], 150), { order: [3, 4, 8, 2, 5, 1, 6, 0, 7, 9], seen: 2 });
  assert.equal(drawOrder(heights, [310, 900], 50).seen, 2, "where it's going counts as on screen");
});

test("a page out of time leaves out only what's off screen, and draws again as that comes near", () => {
  const pieces = new Pieces(), waits = [], drawn = [];
  let redrawn = 0, y = 0;
  const cx = { notify() { redrawn++; }, timer: { after: (_ms, fn) => waits.push(fn) } }, look = () => waits.shift()(cx);
  const draw = (spent, heights = Array(10).fill(100)) => pieces.draw(cx, { spent }, { now: () => heights, views: [y], tall: 150, keep: (i) => i === 9, where: () => y }, (i) => { drawn.push(i); return `p${i}`; });
  assert.ok(draw(0).every(Boolean)); assert.equal(waits.length, 0, "all of it fits");
  assert.deepEqual(draw(99), ["p0", "p1", null, null, null, null, null, null, null, "p9"]);
  look(); assert.equal(redrawn, 0, "still where it was"); assert.equal(waits.length, 1);
  y = 60; look(); assert.equal(redrawn, 1, "half a screen from the next");
  draw(99); y = 700; assert.ok(pieces.near(y), "dragged far down"); look(); assert.equal(redrawn, 2);
  draw(99); y = null; look(); assert.deepEqual([redrawn, waits.length, pieces.left], [2, 0, null], "another page is up");
  y = 0; waits.length = 0; pieces.looking = false; redrawn = 0;
  // One page looks, and another that's out of time comes up before it does.
  let first = 0; pieces.draw(cx, { spent: 99 }, { now: () => Array(10).fill(100), views: [0], tall: 150, keep: () => false, where: () => first }, String);
  first = null; draw(99, [100, 100, ...Array(28)]); assert.equal(waits.length, 1);
  look(); assert.equal(redrawn, 1, "the new page still gets the rest");
  const heights = Array(10).fill(100); draw(99, heights); heights.fill(30, 0, 2);
  assert.ok(pieces.near(0), "what's on screen got shorter, so the next shows");
  // With never any time, each draw still measures a few, so it ends.
  const tall = Array(30).fill(undefined); let draws = 0;
  do { drawn.length = 0; draw(99, tall); for (const i of drawn) tall[i] = 100; draws++; } while (pieces.near(0) && draws < 50);
  assert.ok(draws > 1 && draws < 6 && tall.every(Boolean), `${draws} draws`);
});

test("a word taller than a line by itself is tried letter by letter, and only where the last line starts in it", () => {
  assert.deepEqual(lettersOf(["Say ", "long_name"], [34, 102], 30), ["Say ", ..."long_name"]);
  assert.deepEqual(lettersOf(["long_name"], [68], 30), [..."long_name"]);
  assert.equal(lettersOf(["Say ", "it ", "twice"], [34, 34, 68], 30), null, "each part is a line at most");
  assert.equal(lettersOf(["long_name ", "then more"], [68, 102], 30), null);
});
