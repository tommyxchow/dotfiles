import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { topsOf, blockBox, Glide, Pieces } = await loadMod("../shared/page.js");

// A scroll area that moves a frame after it's asked to, as Herdr's does, and a clock that a sleep moves.
function gliding(t, { from = 0, content = 9000, every = 1 } = {}) {
  t.mock.timers.enable({ apis: ["Date"] });
  const glide = new Glide(),
    seen = [],
    frames = [],
    tops = [0, 100, 5000, 8900];
  let y = from,
    slept = 0,
    asked = null,
    during = null;
  const scroll = {
    offset: () => ({ y }),
    viewport_size: () => ({ height: 400 }),
    content_size: () => ({ height: content }),
    scroll_to_item: (i) => {
      asked = i;
    },
  };
  const frame = () => {
    const drawn = glide.anchor(scroll);
    if (asked === null) return;
    y = asked === 9 ? (drawn?.top ?? 0) : tops[asked];
    asked = null;
    seen.push(y);
  };
  const cx = {
    notify() {},
    sleep: async (ms) => {
      t.mock.timers.tick(ms);
      if (++slept % every === 0) frame();
      frames.push(ms);
      during?.(frames.length);
    },
  };
  return {
    glide,
    seen,
    tops,
    sleep: cx.sleep,
    to: (at, how) => glide.to(scroll, () => ({ item: 9, tops, at }), cx, how),
    at: () => y,
    scroll,
    during: (fn) => {
      during = fn;
    },
    took: () => frames.reduce((sum, ms) => sum + ms, 0),
  };
}

test("a clock set back in the middle of a jump ends it, instead of keeping it going", async (t) => {
  const g = gliding(t);
  g.during((n) => {
    if (n === 5) t.mock.timers.setTime(Date.now() - 86400000);
    if (n > 1000) throw new Error("It never ends.");
  });
  t.mock.timers.setTime(2 * 86400000);
  await g.to(2);
  assert.equal(g.at(), 5000);
});

test("a jump lands where the window draws slower than it's stepped, and one to where it already is stays", async (t) => {
  for (const every of [2, 3, 4, 5])
    for (const at of [1, 2, 0]) {
      const g = gliding(t, { every, from: at ? 0 : 5000 });
      await g.to(at);
      await g.to(at);
      assert.equal(g.at(), g.tops[at], `a draw every ${every} steps`);
      t.mock.timers.reset();
    }
});

test("a jump whose page goes away stops", async (t) => {
  const g = gliding(t);
  let n = 0;
  await g.glide.to(g.scroll, () => (++n < 6 ? { item: 9, tops: g.tops, at: 2 } : null), {
    notify() {},
    sleep: async (ms) => t.mock.timers.tick(ms),
  });
  assert.equal(g.glide.goal, null);
});

// A page of pieces 100 tall in a view of 200, at `at.y`, with a clock of its own.
function paged(t, count, { spent = 0, heights = Array(count).fill(100), known = () => true, ...rest } = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: 1e6 });
  const pieces = new Pieces(),
    waits = [],
    at = { y: 0, redrawn: 0, drawn: [] };
  const cx = {
    notify() {
      at.redrawn++;
    },
    timer: { after: (_ms, fn) => waits.push(fn) },
  };
  const draw = (more = {}) => {
    at.drawn = [];
    const { rows, unseen } = pieces.draw(
      cx,
      { spent },
      { now: () => topsOf(heights), known, views: [at.y], tall: 200, where: () => at.y, ...rest, ...more },
      (i) => {
        at.drawn.push(i);
        return `p${i}`;
      },
    );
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
  assert.deepEqual(
    p.draw({ keep: [2, 9] }),
    ["0-2", "p2", "3-9", "p9", "p10", "p11", "p12", "13-30"],
    "what has to stay is there wherever it is",
  );
  assert.deepEqual(
    p.draw({ views: [1000, 2000] }),
    ["0-9", "p9", "p10", "p11", "p12", "13-20", "p20", "p21", "22-30"],
    "where it's going counts as on screen",
  );
});

test("a picture backdrop skips the folded pieces and the next screen, but keeps a live editor", (t) => {
  const p = paged(t, 6, { heights: [100, 0, 0, 100, 100, 100] });
  assert.deepEqual(p.draw({ covered: true, keep: [5] }), ["p0", "1-3", "p3", "4-5", "p5"]);
  assert.deepEqual(p.draw(), ["p0", "p1", "p2", "p3", "p4", "5-6"]);
});

test("with no time left a page still draws all that's on screen", (t) => {
  const p = paged(t, 30, { spent: 99 });
  p.at.y = 1050;
  assert.deepEqual(p.draw(), ["0-10", "p10", "p11", "p12", "13-30"]);
});

test("with no time left a page nobody has drawn yet draws a few pieces at a time until the screen is full", (t) => {
  const tall = new Set(),
    heights = Array(60).fill(0),
    p = paged(t, 60, { heights, known: (i) => tall.has(i), rest: true, tall: 1600 });
  const drawn = (spent) => {
    const { rows, unseen } = p.pieces.draw(
      p.cx,
      { spent },
      { now: () => topsOf(heights), known: (i) => tall.has(i), rest: true, views: [0], tall: 1600, where: () => 0 },
      (i) => `p${i}`,
    );
    if (rows.filter((row) => row.el).length < 16)
      assert.equal(unseen.length, 0, "none out of sight before the screen is full");
    const made = rows.filter((row) => row.el).map((row) => row.i);
    for (const i of made) {
      tall.add(i);
      heights[i] = 100;
    }
    return made.length;
  };
  assert.equal(drawn(99), 8);
  p.look();
  assert.equal(p.at.redrawn, 1, "it goes on by itself");
  assert.equal(drawn(99), 16);
  assert.equal(drawn(99), 16, "a full screen is all of it");
  tall.clear();
  assert.equal(drawn(99), 16, "a save or a new width takes nothing off the screen");
});

test("a scroll draws again only as what was left out comes near, and never the whole page", (t) => {
  for (const count of [100, 1000]) {
    const p = paged(t, count);
    p.draw();
    let most = 0,
      draws = 0;
    for (p.at.y = 0; p.at.y < 5000; p.at.y += 10)
      if (p.pieces.near(p.at.y)) {
        p.draw();
        draws++;
        most = Math.max(most, p.at.drawn.length);
      }
    assert.ok(most <= 6, `${most} of ${count} pieces at once`);
    assert.ok(draws > 10 && draws <= 110, `${draws} draws for 500 steps`);
    t.mock.timers.reset();
  }
});

test("a page looks again by itself, since a dragged scrollbar says nothing, until another page is up", (t) => {
  const p = paged(t, 30);
  p.draw();
  p.look();
  assert.deepEqual([p.at.redrawn, p.waits.length], [0, 1], "still where it was");
  p.at.y = 700;
  p.look();
  assert.equal(p.at.redrawn, 1, "dragged far down");
  p.draw();
  p.at.y = null;
  p.look();
  assert.deepEqual([p.at.redrawn, p.waits.length, p.pieces.span], [1, 0, null]);
  const short = paged({ mock: { timers: { enable() {}, tick() {} } } }, 2);
  short.draw();
  assert.equal(short.waits.length, 0, "one that's all there has nothing to look for");
});

test("tables in a reading column have one of two widths, and only one that needs more than both goes past them", async () => {
  const { parseDoc } = await loadMod("tc-docs/docs.js"),
    across = { column: 640, reach: 400, past: 400 };
  const wide = (...sizes) => {
    const row = (cell) => `| ${sizes.map(cell).join(" | ")} |`;
    const { blocks } = parseDoc(
      "t.md",
      `# T\n\n${row(() => "Head")}\n${row(() => "---")}\n${row((n) => "word ".repeat(n).trim())}\n`,
      2026,
    );
    return blockBox(
      blocks.find((b) => b.kind === "table"),
      across,
    ).wide;
  };
  assert.deepEqual([wide(1, 1), wide(8, 8), wide(12, 12)], [640, 640, 640], "short ones, and those a line more fits");
  const more = [wide(12, 12, 8), wide(12, 12, 10)];
  assert.equal(more[0], more[1]);
  assert.ok(more[0] > 640);
  assert.ok(wide(12, 12, 12, 12) > more[0], "all of what it needs");
  assert.equal(blockBox({ kind: "text", text: "word" }, across).wide, 640);
});
