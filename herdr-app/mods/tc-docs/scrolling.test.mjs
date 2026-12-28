// A long doc read while it's still being measured, in a page laid out as Herdr does it: each piece has a height that
// the page hears once it's drawn, and a scroll it asks for lands a frame later. The other tests set heights by hand,
// so nothing in them sees what one does to the other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tempFolder } from "../../test/temp-folder.mjs";
import { host, loadMod, nested, find, findAll, kids, style } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";

const TALL = 800,
  FRAME = 16,
  PIECE_MS = 0.6;
let clock = 1.8e12;
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args) {
    if (args.length) super(...args);
    else super(clock);
  }
  static now() {
    return clock;
  }
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
const PLANS = "/fake/home/.claude/plans",
  KEY = "~/.claude/plans/a.md";
const heightOf = (i, words) => (i ? 30 + (words.length % 5) * 20 : 300);
const long = (lines) =>
  `# Long\n\nIntro.\n\n${Array.from({ length: lines }, (_, i) => `${i % 20 ? "" : `## Part ${i}\n\n`}Line ${i} ${"word ".repeat(1 + (i % 9))}`).join("\n\n")}\n`;

async function open(lines, shared = {}, { pieceMs = PIECE_MS, high = heightOf, width = 1400, view = TALL } = {}) {
  const files = { "a.md": typeof lines === "string" ? lines : long(lines) };
  let saves = 0;
  host.reset({
    shared,
    appHome: tempFolder("docs-scroll-"),
    window: { platform: "windows", visible: true },
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }] }],
    exec: async () => ({ code: 0, stderr: "", stdout: `${1.79e12 + saves} ${files["a.md"].length} ${PLANS}/a.md` }),
    readTextFile: async (path) => files[path.slice(PLANS.length + 1)] ?? null,
  });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  let timers = [],
    dirty = true,
    tree = null,
    known = new Map(),
    asked = null,
    tops = [];
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {
      dirty = true;
    },
    stop_propagation() {},
    open_url() {},
    write_to_clipboard() {},
    theme: () => ({
      appearance: "dark",
      colors: {},
      spacing: {},
      radius: {},
      typography: { mono: "M", mono_md: { size: 13 } },
    }),
  };
  const after = (ms, fn) => timers.push({ at: clock + ms, fn }),
    every = [];
  Object.assign(cx, {
    sleep: (ms) => new Promise((resolve) => after(ms, resolve)),
    spawn: (fn) => {
      fn(cx);
    },
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    timer: { every: (ms, fn) => every.push({ ms, next: clock + ms, fn }), after: (ms, fn) => after(ms, () => fn(cx)) },
  });
  const docs = new Docs();
  docs.init(null, cx);
  docs.born = Infinity;
  await settle();
  Object.assign(docs, { width, height: view + 44 });
  Object.defineProperty(docs.motion, "spent", { get: () => 4 + docs.sized.drawn.length * pieceMs });
  const words = (i) => (i ? (docs.doc().blocks[i - 1].text ?? "") : "");
  const lay = (fresh) => {
    const area = docs.doc() && find(tree, `scroll-${KEY}`),
      scroll = docs.scrolls.get(KEY);
    if (!area) {
      known = new Map();
      return;
    }
    scroll.scroll_to_item = (i) => {
      asked = i;
    };
    scroll.viewport = view;
    tops = [];
    let y = 0;
    const now = new Map(),
      says = [];
    const see = (el, path = "") => {
      const i = [{}, ...docs.doc().blocks].findIndex((_piece, i) => docs.boxOf(docs.doc(), i) === el.elementId),
        h = high(i, words(i));
      now.set(path + el.elementId, h);
      if (known.get(path + el.elementId) !== h) says.push([el, h]);
      return h;
    };
    kids(area)
      .filter(Boolean)
      .forEach((el, i) => {
        if (!i) {
          tops.push(el.elementId === "scroll-anchor" ? [style(el, "top"), style(el, "h")] : [0, 0]);
          return;
        }
        if (el.elementId === "unseen") {
          for (const piece of kids(kids(el)[0])) see(piece, "unseen/");
          return;
        }
        const h = el.elementId?.startsWith("piece-") ? see(el) : (style(el, "h") ?? 0);
        tops.push([y, h, el.elementId]);
        y += h;
      });
    scroll.content = Math.max(y, tops[0][0] + tops[0][1]);
    if (asked !== null) {
      const [top, h] = tops[asked];
      asked = null;
      if (top < scroll.y) scroll.y = top;
      else if (top + h > scroll.y + view) scroll.y = top + h - view;
    }
    scroll.y = Math.max(0, Math.min(scroll.y, scroll.content - view));
    if (fresh) {
      known = now;
      for (const [el, height] of says) el[RAW].handlers.on_size_change?.({ width: 700, height }, cx);
    }
  };
  const page = {
    docs,
    cx,
    draws: 0,
    took: [], // How long each draw had taken when it was done.
    async frame() {
      clock += FRAME;
      for (const one of every)
        if (clock >= one.next) {
          one.next = clock + one.ms;
          one.fn(cx);
        }
      const due = timers.filter((one) => one.at <= clock);
      timers = timers.filter((one) => one.at > clock);
      for (const { fn } of due) fn();
      await settle();
      const fresh = dirty;
      if (fresh) {
        dirty = false;
        page.draws++;
        const { drawing } = docs.motion;
        docs.motion.drawing = (cx, draw) =>
          drawing.call(docs.motion, cx, () => {
            const el = draw();
            page.took.push(docs.motion.spent);
            return el;
          });
        tree = docs.render(cx);
        docs.motion.drawing = drawing;
      }
      lay(fresh);
      await settle();
    },
    async run(frames) {
      for (let i = 0; i < frames; i++) await page.frame();
    },
    async measured() {
      let frames = 0;
      while (page.left() && frames < 2000) {
        await page.frame();
        frames++;
      }
      return frames;
    },
    left: () => docs.doc().blocks.length + 1 - docs.sized.pieces.size,
    scroll: () => docs.scrolls.get(KEY),
    redraw() {
      tree = docs.render(cx);
      lay(true);
    },
    at: (id) => find(tree, id),
    bottom: (piece) => {
      const [top, height] = tops.find((row) => row[2] === docs.boxOf(docs.doc(), piece));
      return top + height - page.scroll().y;
    },
    resize(width, height) {
      view = height;
      page.at("docs")[RAW].handlers.on_size_change({ width, height: view + 44 }, cx);
    },
    holds: (input) => findAll(tree, (n) => n.arg === input).length > 0,
    wheel: () => find(tree, `scroll-${KEY}`)[RAW].handlers.on_scroll_wheel({}, cx),
    piece: (text) => docs.doc().blocks.findIndex((block) => block.text?.includes(text)) + 1,
    top: (piece) => Array.from({ length: piece }, (_, i) => high(i, words(i))).reduce((sum, h) => sum + h, 0),
    // Whether a piece is on screen, by where it really is.
    shows: (text) => {
      const i = page.piece(text),
        id = docs.boxOf(docs.doc(), i),
        { y } = page.scroll();
      return tops.some(([top, h, el]) => el === id && top < y + view && top + h > y);
    },
    // Whether part of the screen is an empty gap where pieces should be.
    blank: () => {
      const { y } = page.scroll();
      return tops.slice(1).some(([top, h, el]) => h && !el?.startsWith("piece-") && top < y + view && top + h > y);
    },
    // Reading a doc takes a few steps with a wait between, so frames go by while it loads.
    async until(done, check = () => {}) {
      for (let i = 0; !done(); i++) {
        assert.ok(i < 100, "it loads");
        await page.frame();
        check();
      }
    },
    // `check` sees every frame until it's loaded, the last of which is the first with the new text.
    async save(change, check) {
      files["a.md"] = change(files["a.md"]);
      saves++;
      let over = false;
      docs.load(cx).then(() => {
        over = true;
      });
      await page.until(() => over, check);
      dirty = true;
    },
  };
  await page.until(() => docs.doc(KEY));
  page.draws = 0;
  if (docs.here() !== KEY) docs.show(KEY, cx);
  return page;
}
const settled = async (lines) => {
  const page = await open(lines);
  await page.measured();
  await page.run(40);
  return page;
};

// Open beside the last paragraph above the bar. The editor and the paragraph containing it report their sizes separately.
async function commentAtFoot(t, { slow = false, late = false } = {}) {
  const lines = (n) => Array.from({ length: n }, (_, i) => `Line ${i}.`).join("\n\n"),
    body = `# Plan\n\nVerdict: needs you: one question.\n\n## First\n\n${lines(12)}\n\n## Middle\n\n${lines(slow ? 320 : 38)}\n\n## 20. Which way?\n\n- **a. List.** Recommended.\n- **b. Reader.**\n\n## Last\n`;
  let piece,
    extra = 0;
  const page = await open(
    body,
    {},
    {
      width: 1920,
      view: 1080,
      pieceMs: slow ? 2 : PIECE_MS,
      high: (i, words) => (i === 0 ? 434 : words === "First" ? 54 : 44) + (i === piece ? extra : 0),
    },
  );
  const { docs, cx } = page,
    size = (id, height) => page.at(id)[RAW].handlers.on_size_change({ width: 400, height }, cx),
    bar = (height) => size(`float-${KEY}-in`, height),
    grow = () => {
      extra = 62;
      cx.notify();
    };
  if (!slow) await page.measured();
  await page.run(14);
  piece = page.piece("Line 11.");
  bar(38);
  assert.equal(page.bottom(piece), 1016);
  docs.comments.point(true, piece - 1, cx);
  await page.frame();
  page.at(`comment-${piece - 1}`)[RAW].handlers.on_click({}, cx);
  cx.notify();
  await page.frame();
  const input = docs.comments.input;
  input.listeners.focus({}, cx);
  t.after(() => input.listeners.blur({}, cx));
  size("comment-box", 40);
  if (!late) grow();
  const check = async () => {
    await page.measured();
    await page.run(80);
    assert.equal(InputState.focused, input);
    assert.ok(page.holds(input) && docs.comments.focused);
    assert.equal(page.bottom(piece), docs.overBar(docs.doc()), "the comment stops just clear of the bar");
  };
  return { page, input, grow, bar, check };
}

test("a focused inline comment clears the bar once the rest of a long doc is measured", async (t) => {
  const { page, check } = await commentAtFoot(t, { slow: true });
  await page.run(30);
  assert.ok(page.left() > 0);
  await check();
});

test("a focused inline comment clears the bar when its paragraph reports its height late", async (t) => {
  const { page, grow, check } = await commentAtFoot(t, { late: true });
  await page.run(40);
  grow();
  await check();
});

test("a focused inline comment stays clear as the view shortens or the bar grows", async (t) => {
  const { page, bar, check } = await commentAtFoot(t);
  await check();
  page.resize(1920, 1020);
  await check();
  bar(70);
  await check();
});

for (const when of ["pending", "moving"]) {
  for (const interrupt of ["wheel", "drag", "blur", "top", "another comment"]) {
    test(`a ${when} inline comment scroll gives way to ${interrupt}`, async (t) => {
      const { page, input, bar } = await commentAtFoot(t);
      const { docs, cx } = page,
        scroll = page.scroll();
      if (when === "moving") {
        await page.until(() => scroll.y > 0);
        assert.ok(scroll.y < 60);
      } else await page.frame();
      if (interrupt === "wheel") page.wheel();
      if (interrupt === "drag") scroll.y = when === "moving" ? 120 : 12;
      if (interrupt === "blur") input.listeners.blur({}, cx);
      if (interrupt === "top") docs.toTop(docs.doc(), cx);
      if (interrupt === "another comment") docs.comments.open(docs.doc(), page.piece("Middle") - 1);
      const at = interrupt === "top" ? 0 : scroll.y;
      await page.run(45);
      bar(70);
      await page.run(60);
      assert.equal(scroll.y, at);
    });
  }
}

test("a jump while a focused inline comment waits for measurements keeps its destination", async (t) => {
  const { page } = await commentAtFoot(t, { slow: true });
  await page.run(30);
  assert.ok(page.left() > 0);
  const { docs, cx } = page;
  docs.jump(docs.doc(), page.piece("First") - 1, cx);
  await page.measured();
  await page.run(90);
  assert.equal(page.scroll().y, page.top(page.piece("First")));
  page.resize(1920, 550);
  await page.run(90);
  assert.equal(page.scroll().y, page.top(page.piece("First")));
});

test("a focused inline comment keeps the text and caret through a late resize", async (t) => {
  const { page, input, check } = await commentAtFoot(t);
  await check();
  input.set_value("A question");
  input.listeners.change({}, page.cx);
  input.set_selected_range({ start: 2, end: 4 });
  page.resize(420, 950);
  await check();
  assert.equal(input.value(), "A question");
  assert.deepEqual(input.selected_range(), { start: 2, end: 4 });
});

test("a focused inline comment finishes clear when the view shrinks during the opening scroll", async (t) => {
  const { page, check } = await commentAtFoot(t);
  await page.until(() => page.scroll().y > 0);
  page.resize(1920, 920);
  await check();
});

test("a redraw after a scrollbar drag leaves the inline comment where it was dragged", async (t) => {
  const { page } = await commentAtFoot(t);
  await page.until(() => page.scroll().y > 0);
  page.scroll().y = 120;
  page.redraw();
  await page.run(60);
  assert.equal(page.scroll().y, 120);
});

test("pressing Comment again on the same paragraph keeps its opening scroll", async (t) => {
  const { page, check } = await commentAtFoot(t);
  page.at(`comment-${page.piece("Line 11.") - 1}`)[RAW].handlers.on_click({}, page.cx);
  await check();
});

test("scrolling away from a focused inline comment wins over late measurements and resizing", async (t) => {
  const { page, check, bar } = await commentAtFoot(t);
  await check();
  page.scroll().y = 0;
  page.wheel();
  page.resize(1920, 950);
  bar(70);
  await page.run(80);
  assert.equal(page.scroll().y, 0);
});

test("On this page follows a short final section at the bottom and returns when scrolling back", async () => {
  const page = await settled(41),
    scroll = page.scroll(),
    bottom = scroll.content - TALL,
    current = () => page.docs.doc().blocks[page.docs.drawnSection.section].text;
  for (const [y, heading] of [
    [bottom, "Part 40"],
    [bottom - 20, "Part 20"],
  ]) {
    scroll.y = y;
    page.wheel();
    await page.run(20);
    assert.equal(current(), heading);
  }
});

test("On this page doesn't jump to the last section at the end of what's measured so far", async () => {
  const page = await open(1200),
    scroll = page.scroll();
  await page.frame();
  assert.ok(page.left() > 0, "most of it isn't measured yet");
  scroll.y = scroll.content - TALL;
  assert.ok(scroll.y > 0);
  const { section } = page.docs.section(page.docs.doc());
  assert.notEqual(page.docs.doc().blocks[section]?.text, "Part 1180");
});

test("On this page starts at the first section when the whole doc fits", async () => {
  const page = await settled(1);
  await page.save(() => "# Short\n\n## First\n\n## Last\n");
  await page.run(40);
  assert.ok(page.scroll().content <= TALL);
  assert.equal(page.docs.doc().blocks[page.docs.drawnSection.section].text, "First");
});

test("Find opens on a doc longer than it reads at once, and is right as soon as it's read", async () => {
  const page = await settled(1200);
  page.docs.openFind();
  page.cx.notify();
  await page.run(20); // A draw that throws fails here, as it did before Find had read anything.
  page.docs.look("Line 900 ", page.cx);
  await page.run(60);
  assert.ok(page.shows("Line 900 "));
});

// A link gives up after a while, for a doc that never comes. This one is only long, on a slow computer.
const linked = async (page) => {
  await page.run(3);
  page.docs.arriving = { question: "part-380", until: clock + 300 };
  page.cx.notify();
};
test("a link into a doc that takes long to measure waits for that, and gets to its section", async () => {
  const page = await open(400);
  await linked(page);
  await page.measured();
  await page.run(200);
  assert.equal(page.scroll().y, page.top(page.piece("Part 380")));
});

test("someone who scrolls while a link still waits stays where they are", async () => {
  const page = await open(400);
  await linked(page);
  await page.run(5);
  page.scroll().y = 500;
  page.wheel();
  await page.measured();
  await page.run(200);
  assert.ok(page.scroll().y < 2000, `${page.scroll().y}`);
});

test("neither does it pull away someone who dragged the scroll bar or went to another section meanwhile", async () => {
  for (const goes of [
    (page) => (page.scroll().y = 500),
    (page) => page.docs.jump(page.docs.doc(), page.piece("Part 20") - 1, page.cx),
    (page) => page.docs.toTop(page.docs.doc(), page.cx),
  ]) {
    const page = await open(400);
    await linked(page);
    await page.run(5);
    goes(page);
    await page.measured();
    await page.run(200);
    assert.ok(page.scroll().y < 4000, `${page.scroll().y} after ${goes}`);
  }
});

test("a jump made just after a doc opens gets to its section", async () => {
  const page = await open(400);
  await page.run(3);
  const at = page.piece("Part 380");
  page.docs.jump(page.docs.doc(), at - 1, page.cx);
  await page.run(200);
  assert.equal(page.scroll().y, page.top(at));
});

test("on a slow computer no draw measures a long doc for so long that Herdr cuts it off, and all of it is still measured", async () => {
  const page = await open(300, {}, { pieceMs: 3 });
  page.docs.show(KEY, page.cx);
  await page.measured();
  assert.equal(page.left(), 0);
  assert.ok(Math.max(...page.took) < 45, `the longest took ${Math.max(...page.took)} ms, with 50 the limit`);
});

test("on a slow computer a jump across a long doc isn't cut off for drawing both ends of it, and gets there", async () => {
  const page = await open(300, {}, { pieceMs: 2.4 });
  page.docs.show(KEY, page.cx);
  await page.measured();
  page.took.length = 0;
  page.docs.jump(page.docs.doc(), page.piece("Line 200 ") - 1, page.cx);
  await page.run(60);
  assert.ok(page.shows("Line 200 "), "it's there");
  assert.equal(page.blank(), false, "with nothing missing on screen");
  assert.ok(Math.max(...page.took) < 45, `the longest took ${Math.max(...page.took)} ms, with 50 the limit`);
});

test("a page at rest draws nothing, with a picture open too", async () => {
  const page = await settled(100);
  let drawn = page.draws;
  await page.run(120);
  assert.ok(page.draws - drawn <= 1, `${page.draws - drawn} draws`);
  page.docs.pieces.movedAt = Date.now();
  page.docs.comments.over = 3;
  page.cx.notify();
  await page.frame();
  page.docs.openImage({ path: "/x.png", size: { width: 900, height: 500 }, alt: "x" });
  page.cx.notify();
  await page.run(30);
  drawn = page.draws;
  await page.run(120);
  assert.ok(page.draws - drawn <= 1, `${page.draws - drawn} draws under a picture`);
});

// The pieces drawn while `work` goes on, by how often each was.
async function drawnIn(page, work) {
  const drawn = new Map(),
    { seated } = page.docs;
  page.docs.seated = (t, doc, i, ...rest) => {
    const { text } = doc.blocks[i];
    drawn.set(text, (drawn.get(text) ?? 0) + 1);
    return seated.call(page.docs, t, doc, i, ...rest);
  };
  await work();
  delete page.docs.seated;
  return drawn;
}

test("a save draws what it changed and what's on screen, and not all of a long doc again", async () => {
  const page = await settled(600);
  let was = page.draws;
  const drawn = await drawnIn(page, async () => {
    await page.save((text) => text.replace("Line 300 ", "One line more.\n\nLine 300 again "));
    await page.run(80);
  });
  assert.ok(page.draws - was < 20, `${page.draws - was} draws`);
  assert.ok(drawn.size < 100, `${drawn.size} pieces of 630`);
  assert.ok(drawn.has("One line more."));
  assert.equal(page.left(), 0, "all of it is measured");
  assert.deepEqual(
    page.docs.tops(page.docs.doc()),
    Array.from({ length: page.docs.doc().blocks.length + 2 }, (_, i) => page.top(i)),
    "each is where it really is",
  );
});

test("saves on screen, of every size, leave a page that's all measured, right and at rest", async () => {
  const page = await settled(120);
  let seed = 7;
  const roll = (n) => (seed = (seed * 48271) % 2147483647) % n,
    // Words that make a part as tall as one of five, so a new one is often as tall as what was there.
    words = () => `New ${"x".repeat(roll(5))}${roll(3) ? "" : " and more"}`;
  for (let i = 0; i < 40; i++) {
    await page.save((text) => {
      const parts = text.split("\n\n"),
        at = 2 + roll(14);
      if (roll(4)) parts.splice(at, roll(2), words());
      else parts.splice(at, 1);
      return parts.join("\n\n");
    });
    await page.run(100); // Past the second it holds what's being read for.
    const said = `after save ${i}`;
    assert.ok(page.docs.measured(page.docs.doc()), said);
    assert.deepEqual(
      page.docs.tops(page.docs.doc()),
      Array.from({ length: page.docs.doc().blocks.length + 2 }, (_, i) => page.top(i)),
      said,
    );
    const was = page.draws;
    await page.run(60);
    assert.ok(page.draws - was < 10, `${page.draws - was} draws at rest ${said}`); // It counts as read after a while, once.
  }
});

test("a doc that's missing from one read and comes back longer has a box of its own for each part", async () => {
  const page = await settled(30),
    { docs } = page,
    boxes = () => docs.doc().blocks.map((_block, i) => docs.boxOf(docs.doc(), i + 1));
  await page.save((text) => text.replace(/Line 3 [^]*?(?=Line 9 )/, ""));
  await page.run(20);
  docs.keepHeights([]);
  docs.docs = [];
  await page.save((text) => `${text}\n${long(30)}`);
  await page.run(20);
  assert.equal(new Set(boxes()).size, docs.doc().blocks.length);
});

test("a picture still being read when its doc is saved is asked for again, though it's out of sight", async () => {
  const page = await open(300);
  await page.save((text) => `${text}\n![A house](house.png)\n`);
  await page.measured();
  await page.run(40);
  const { docs } = page,
    id = `${KEY}|house.png`;
  // As it is while the file is read, and as the next load leaves it.
  docs.images.set(id, { loading: true, reading: false, hash: null, path: null });
  await page.save((text) => text.replace("Line 3 ", "Line 3 again "));
  await page.run(80);
  assert.equal(docs.loading(docs.doc()), false);
});

test("a save over what's being read leaves it where it is, from its first frame", async () => {
  const page = await settled(400),
    at = page.piece("Line 200 ");
  page.docs.jump(page.docs.doc(), at - 1, page.cx);
  await page.run(120);
  page.wheel();
  await page.run(40);
  const down = () => page.top(page.piece("Line 200 ")) - page.scroll().y,
    was = down();
  await page.save((text) =>
    text.replace("Line 20 ", "One.\n\nTwo.\n\nLine 20 ").replace("Line 40 ", "Line 40 with more words in it "),
  );
  const seen = [];
  for (let i = 0; i < 60; i++) {
    await page.frame();
    seen.push(Math.round(down() - was));
  }
  assert.ok(
    seen.slice(2).every((moved) => !moved),
    `${seen}`,
  ); // The first draws with the new text have still to land.
  assert.equal(page.left(), 0);
});

// The sub-headings folding in "On this page" just now, by their section's words.
const folding = (page) => {
  const { blocks } = page.docs.doc();
  return [...(page.docs.motion.folds?.keys?.() ?? [])]
    .filter((id) => id.startsWith("under-"))
    .map((id) => blocks[Number(id.split("|").at(-1))]?.text);
};
