import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { partsOf, lettersOf, captionOf, topsOf, pieceAt, Glide, Pieces } = await loadMod("../shared/page.js");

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
  return { glide, seen, tops, sleep: cx.sleep, to: (at, how) => glide.to(scroll, () => ({ item: 9, tops, at }), cx, how), at: () => y, scroll, during: (fn) => { during = fn; }, took: () => frames.reduce((sum, ms) => sum + ms, 0) };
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

test("a jump at once shows no place on the way, however far, and still lands right when the first try is missed", async (t) => {
  const g = gliding(t, { every: 3 });
  for (const [to, y] of [[2, 5000], [1, 100], [3, 8600]]) {
    g.seen.length = 0; await g.to(to, { atOnce: true });
    assert.deepEqual([g.at(), new Set(g.seen).size], [y, 1]);
  }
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

test("the piece at a height is the one it falls in, past any with no height", () => {
  const tops = [0, 100, 100, 250, 400];
  assert.deepEqual([0, 99, 100, 249, 250, 399, 400, 9000].map((y) => pieceAt(tops, y)), [0, 0, 2, 2, 3, 3, 4, 4]);
});

// A page of pieces 100 tall in a view of 200, at `at.y`, with a clock of its own.
function paged(t, count, { spent = 0, heights = Array(count).fill(100), known = () => true, ...rest } = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: 1e6 });
  const pieces = new Pieces(), waits = [], at = { y: 0, redrawn: 0, drawn: [] };
  const cx = { notify() { at.redrawn++; }, timer: { after: (_ms, fn) => waits.push(fn) } };
  const draw = (more = {}) => {
    at.drawn = [];
    const { rows, unseen } = pieces.draw(cx, { spent }, { now: () => topsOf(heights), known, views: [at.y], tall: 200, where: () => at.y, ...rest, ...more }, (i) => { at.drawn.push(i); return `p${i}`; });
    at.unseen = unseen;
    return rows.map((r) => r.el ?? `${r.from}-${r.to}`);
  };
  return { pieces, waits, at, cx, heights, draw, look: () => waits.shift()(cx), rests: () => t.mock.timers.tick(200) };
}

test("a page draws what's on screen and half a screen past it, and a space for the rest on each side", (t) => {
  const p = paged(t, 30);
  assert.deepEqual(p.draw(), ["p0", "p1", "p2", "3-30"]);
  p.at.y = 1000;
  assert.deepEqual(p.draw(), ["0-9", "p9", "p10", "p11", "p12", "13-30"]);
  assert.deepEqual(p.draw({ keep: [2, 9] }), ["0-2", "p2", "3-9", "p9", "p10", "p11", "p12", "13-30"], "what has to stay is there wherever it is");
  assert.deepEqual(p.draw({ views: [1000, 2000] }), ["0-9", "p9", "p10", "p11", "p12", "13-20", "p20", "p21", "22-30"], "where it's going counts as on screen");
});

test("with no time left a page still draws all that's on screen", (t) => {
  const p = paged(t, 30, { spent: 99 }); p.at.y = 1050;
  assert.deepEqual(p.draw(), ["0-10", "p10", "p11", "p12", "13-30"]);
});

test("a scroll draws again only as what was left out comes near, and never the whole page", (t) => {
  for (const count of [100, 1000]) {
    const p = paged(t, count); p.draw();
    let most = 0, draws = 0;
    for (p.at.y = 0; p.at.y < 5000; p.at.y += 10) if (p.pieces.near(p.at.y)) { p.draw(); draws++; most = Math.max(most, p.at.drawn.length); }
    assert.ok(most <= 6, `${most} of ${count} pieces at once`);
    assert.ok(draws > 10 && draws <= 110, `${draws} draws for 500 steps`);
    t.mock.timers.reset();
  }
});

test("a page nobody has measured starts at its top, or at the piece it's opened at", (t) => {
  const p = paged(t, 30, { heights: Array(30).fill(undefined), known: () => false });
  assert.equal(p.draw()[0], "p0");
  assert.deepEqual(p.draw({ aim: [12] }).slice(0, 2), ["0-12", "p12"]);
  p.heights.fill(100, 0, 5); p.at.y = 200;
  assert.deepEqual(p.draw({ known: (i) => i < 5, aim: [12] }).slice(1, 3), ["p1", "p2"], "what's on screen comes first");
});

test("a page looks again by itself, since a dragged scrollbar says nothing, until another page is up", (t) => {
  const p = paged(t, 30); p.draw();
  p.look(); assert.deepEqual([p.at.redrawn, p.waits.length], [0, 1], "still where it was");
  p.at.y = 700; p.look(); assert.equal(p.at.redrawn, 1, "dragged far down");
  p.draw(); p.at.y = null; p.look(); assert.deepEqual([p.at.redrawn, p.waits.length, p.pieces.span], [1, 0, null]);
  const short = paged({ mock: { timers: { enable() {}, tick() {} } } }, 2); short.draw();
  assert.equal(short.waits.length, 0, "one that's all there has nothing to look for");
});

test("what's on screen getting shorter brings in what's under it", (t) => {
  const p = paged(t, 30); p.draw();
  assert.ok(!p.pieces.near(0));
  p.heights.fill(20, 0, 3);
  assert.ok(p.pieces.near(0));
});

test("a page never drawn whole is measured a few at a time while it holds still, each piece once", (t) => {
  const seen = new Set(), p = paged(t, 60, { spent: 99, heights: Array(60).fill(undefined), known: (i) => seen.has(i) });
  const step = () => { p.draw({ rest: seen.size < 60 }); for (const i of p.at.drawn) { seen.add(i); p.heights[i] = 100; } };
  step(); p.at.y = 300; step(); // It moved, so only what's there is drawn.
  assert.ok(seen.size < 20 && !p.pieces.near(p.at.y), `${seen.size} drawn on the way`);
  p.rests(); p.draw({ rest: true });
  assert.ok(p.at.unseen.length >= 8 && !p.at.unseen.includes("p3"), "out of sight, apart from what's on screen");
  let draws = 0;
  while (p.pieces.near(p.at.y) && draws < 50) { const known = seen.size; step(); assert.ok(seen.size - known <= 10); draws++; }
  assert.ok(draws > 3 && draws < 10 && seen.size === 60, `${draws} draws, ${seen.size} pieces`);
});

test("a word taller than a line by itself is tried letter by letter, and only where the last line starts in it", () => {
  assert.deepEqual(lettersOf(["Say ", "long_name"], [34, 102], 30), ["Say ", ..."long_name"]);
  assert.deepEqual(lettersOf(["long_name"], [68], 30), [..."long_name"]);
  assert.equal(lettersOf(["Say ", "it ", "twice"], [34, 34, 68], 30), null, "each part is a line at most");
  assert.equal(lettersOf(["long_name ", "then more"], [68, 102], 30), null);
});
