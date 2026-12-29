import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text, theme } from "../test/fake-host.mjs";

const { topsOf, blockBox, Glide, Pieces } = await loadMod("../shared/page.js");

test("a retired pick falls back to the first remaining serif, or to Sans without any", async () => {
  const { SERIFS } = await import("./serifs.js"),
    { pageFont } = await loadMod("../shared/page.js"),
    all = [...SERIFS];
  host.reset({ window: { platform: "macos" } });
  try {
    for (const one of all) {
      host.state.shared["tc.docs.font"] = { font: "libron", serif: one.value };
      SERIFS.splice(0, SERIFS.length, ...all.filter((face) => face !== one));
      assert.equal(pageFont(), SERIFS[0]?.family ?? "Allo TT");
      assert.equal(host.state.shared["tc.docs.font"].serif, one.value);
    }
    SERIFS.length = 0;
    assert.equal(pageFont(), "Allo TT");
  } finally {
    SERIFS.splice(0, SERIFS.length, ...all);
    host.reset({});
  }
});

test("changing the reading default reaches an open page, a Docs pick wins until the next change", async () => {
  const { pageFont, titled } = await loadMod("../shared/page.js"),
    { setReadingFont } = await loadMod("../shared/reading-font.js");
  host.reset({ window: { platform: "windows" }, layoutOptions: { reading_font: "literata" } });
  try {
    assert.equal(pageFont(), "Literata");
    host.state.layoutOptions.reading_font = "roboto";
    assert.equal(pageFont(), "Roboto Serif 14pt 14pt");
    const family = { font_family: (name) => name };
    assert.equal(titled(30)(family), "TC Title RS");
    assert.equal(titled(24)(family), "Roboto Serif 20pt 20pt");
    setReadingFont({ font: "allo" });
    assert.equal(pageFont(), "Allo TT");
    host.state.layoutOptions.reading_font = "literata";
    assert.equal(pageFont(), "Literata");
    host.state.layoutOptions.reading_font = "roboto";
    assert.equal(pageFont(), "Roboto Serif 14pt 14pt", "returning to a default doesn't bring back the old override");
  } finally {
    host.reset({});
  }
});

test("a Docs pick survives a retired Settings default and a new first serif", async () => {
  const { SERIFS } = await import("./serifs.js"),
    { pageFont } = await loadMod("../shared/page.js"),
    { setReadingFont } = await loadMod("../shared/reading-font.js"),
    { saveKept } = await loadMod("../shared/tell.js");
  const all = [...SERIFS];
  try {
    for (const from of ["besley", "literata"]) {
      const layoutOptions = { reading_font: from };
      host.reset({ window: { platform: "windows" }, layoutOptions, shared: {} });
      if (from === "besley") SERIFS.push({ value: from, family: "Besley" });
      setReadingFont({ font: "libron", serif: "roboto" });
      saveKept(true);
      if (from === "besley") SERIFS.pop();
      else SERIFS.unshift(SERIFS.splice(1, 1)[0]);
      host.state.layoutOptions.reading_font = SERIFS[0].value;
      assert.equal(pageFont(), "Roboto Serif 14pt 14pt", from);
      saveKept(true);
      assert.equal(host.state.shared["tc.docs.font"].serif, "roboto");
      host.state.layoutOptions.reading_font = "allo";
      assert.equal(pageFont(), "Allo TT", "the next deliberate Settings change still wins");
      saveKept(true);
    }
  } finally {
    SERIFS.splice(0, SERIFS.length, ...all);
    host.reset({});
  }
});

test("a live interface font follows Settings through Sans, labels, and digits without changing Serif", async () => {
  const { pageFont } = await loadMod("../shared/page.js"),
    { answerMark } = await loadMod("../shared/decided-view.js"),
    { figures } = await loadMod("../shared/figures.js");
  host.reset({ settings: {}, fonts: ["Allo TT", "Allo TT Tabular", "Segoe UI", "Geist"] });
  try {
    for (const name of ["Segoe UI", "Geist", "Gone", "Allo TT"]) {
      host.state.settings.ui_font_family = name;
      const expected = name === "Gone" ? "Allo TT" : name;
      assert.equal(pageFont(), expected);
      assert.equal(style(answerMark(theme(), "A"), "font_family"), expected);
      assert.equal(style(figures(12, 13), "font_family"), expected === "Allo TT" ? "Allo TT Tabular" : expected);
    }
    host.state.settings.ui_font_family = "Geist";
    host.state.shared["tc.docs.font"] = { font: "libron", serif: "literata" };
    assert.equal(pageFont(), "Literata");
    assert.equal(style(answerMark(theme(), "B"), "font_family"), "Geist");
  } finally {
    host.reset({});
  }
});

test("the answer and copy button follow the last line together, even if they wrap", async () => {
  const { drawPiece } = await loadMod("../shared/page.js");
  const { answerMark } = await loadMod("../shared/decided-view.js");
  const { dress } = await loadMod("../shared/look.js");
  const t = dress(theme());
  for (const kind of ["h2", "h3"]) {
    const draw = () =>
      drawPiece(
        t,
        kind,
        [{ kind, text: "Which view?" }],
        0,
        { column: 200 },
        {
          copy: { on: true },
          says: { el: answerMark(t, "A"), picked: true },
        },
      );
    for (const n of findAll(draw(), (el) => el.elementId?.includes("|Which view?|") && el.handlers.on_size_change)) {
      n.handlers.on_size_change({ height: text(n).includes("view?") ? 54 : 27 }, { notify() {} });
    }
    const tail = find(draw(), `after-${kind}`);
    assert.ok(tail);
    assert.equal(text(tail), "view?You picked A");
    assert.ok(find(tail, `link-${kind}`));
    assert.ok(style(tail, "flex_wrap"));
  }
});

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

// Herdr draws us in the same frame as a step of the wheel, and lays out all of it each time. So what's drawn past the screen only costs.
test("while the wheel turns a page draws little past the screen on its way and nothing behind it, and none on screen is ever missing", (t) => {
  for (const [from, by] of [
    [2000, 30],
    [7000, -30],
  ]) {
    const p = paged(t, 100);
    p.at.y = from;
    p.draw();
    assert.equal(p.at.drawn.length, 4, "at rest it's half a screen on both sides");
    const step = (way) => {
      t.mock.timers.tick(16);
      p.pieces.wheeled();
      p.at.y += way;
      p.pieces.moves(p.at.y);
      if (p.pieces.near(p.at.y)) p.draw();
      const [first, last] = [Math.floor(p.at.y / 100), Math.ceil((p.at.y + 200) / 100) - 1];
      for (let i = first; i <= last; i++) assert.ok(p.at.drawn.includes(i), `piece ${i} is missing at ${p.at.y}`);
      return p.at.drawn.length;
    };
    const drawn = Array.from({ length: 100 }, () => step(by)).slice(10);
    assert.ok(Math.max(...drawn) <= 4, `${Math.max(...drawn)} pieces`);
    for (let i = 0; i < 40; i++) step(-by); // Turned back, where nothing was kept.
    // At rest it has half a screen on both sides again, since a drag of the scroll bar says nothing.
    p.at.redrawn = 0;
    for (let i = 0; i < 40; i++) {
      t.mock.timers.tick(20);
      p.look();
      if (p.at.redrawn === 1 && p.at.drawn.length < 5) p.draw();
    }
    assert.equal(p.at.redrawn, 1, "once");
    for (const y of [p.at.y - 90, p.at.y + 290]) assert.ok(p.at.drawn.includes(Math.floor(y / 100)), `${y} is missing`);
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

test("the corners of code and a table are always the color it stands on: the page's, one it's given, or the blue of what's new, also under the pointer", async () => {
  const { drawPiece } = await loadMod("../shared/page.js"),
    { pageOf } = await loadMod("../shared/markdown.js"),
    { dress, lookOf, seenOver } = await loadMod("../shared/look.js"),
    { window } = globalThis,
    { paint_path } = window,
    { blocks } = pageOf("```\nnpm test\n```\n\n| a | b |\n|-|-|\n| 1 | 2 |\n");
  assert.deepEqual(
    blocks.map(({ kind }) => kind),
    ["code", "table"],
  );
  const names =
      "background foreground chrome popover muted dim accent blocked working ansi1 ansi2 ansi3 ansi4 ansi5 ansi6 ansi7 ansi8 ansi9 ansi10 ansi11 ansi12 ansi0",
    // Two of Herdr's own themes, dark and light (look.test.mjs).
    colors = [
      "17191d eeeeef 101114 25272b 98999b 696a6d 96b2d7 f0705f e5c07b dc8c95 a6bd91 d8be87 96b2d7 b5a2ce 8cbdc3 d2d4d9 818793 f0a5ad bad5a2 ead2a1 b0cbef 45484f",
      "ffffff 1b1b1e f1f1ee ffffff 69696b 7f7f81 1f62d0 c93c2c 9a6700 c62a2a 1a7f37 8f5d00 1f62d0 7a45c8 0f6f74 5f6068 7b7e87 d1242f 1f883d 9a6700 0969da 25272c",
    ];
  for (const own of colors) {
    const given = names.split(" ").map((name, i) => [name, `#${own.split(" ")[i]}`]),
      t = dress({ ...theme(), border: "#88888840", ...Object.fromEntries(given) }),
      { marks, over } = lookOf(t);
    for (const [how, color] of [
      [{}, t.background],
      [{ ground: "#123456" }, "#123456"],
      [{ fresh: {} }, marks.pane],
      [{ fresh: { lit: true } }, seenOver(marks.pane, over)],
    ])
      for (const i of blocks.keys()) {
        assert.match(color, /^#[0-9a-f]{6}$/);
        const fills = [];
        try {
          window.paint_path = (path, fill) => {
            fills.push(fill);
            return paint_path.call(window, path, fill);
          };
          drawPiece(t, `p${i}`, blocks, i, { column: 300 }, { onLink() {}, ...how });
        } finally {
          window.paint_path = paint_path;
        }
        assert.deepEqual(fills, Array(4).fill(color), `${blocks[i].kind} ${JSON.stringify(how)}`);
      }
  }
});
