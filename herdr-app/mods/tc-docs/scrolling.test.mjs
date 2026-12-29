// A long doc read while it's still being measured, in a page laid out as Herdr does it: each piece has a height that
// the page hears once it's drawn, and a scroll it asks for lands a frame later. The other tests set heights by hand,
// so nothing in them sees what one does to the other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tempFolder } from "../../test/temp-folder.mjs";
import { host, loadMod, nested, find, findAll, kids, style } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { hash } from "../../shared/markdown.js";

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

class Entity {
  constructor(View, props, cx) {
    this.view = new View();
    this.view.init(props, cx);
  }
  release() {
    this.gone = true;
  }
}
// `lines` is how many a made-up doc has, or a doc of its own.
async function open(
  lines,
  shared = {},
  { pieceMs = PIECE_MS, high = heightOf, width = 1400, view = TALL, others = {} } = {},
) {
  const files = { "a.md": typeof lines === "string" ? lines : long(lines), ...others };
  let saves = 0,
    drawing = false;
  // Herdr refuses a new view during a draw.
  const draws = (draw) => {
    const was = drawing;
    drawing = true;
    try {
      return draw();
    } finally {
      drawing = was;
    }
  };
  host.reset({
    shared,
    appHome: tempFolder("docs-scroll-"),
    window: { platform: "windows", visible: true },
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }] }],
    exec: async () => ({
      code: 0,
      stderr: "",
      stdout: Object.keys(files)
        .map((name) => `${1.79e12 + (name === "a.md" ? saves : 0)} ${files[name].length} ${PLANS}/${name}`)
        .join("\n"),
    }),
    readTextFile: async (path) => files[path.slice(PLANS.length + 1)] ?? null,
  });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  let timers = [],
    dirty = true,
    tree = null,
    known = new Map(),
    asked = null,
    tops = [];
  // As in Herdr, a view inside the page keeps what it drew until it's told to draw again, and its first drawing comes with the page's.
  const inside = new Map(),
    keeps = (entity) => {
      const its = { drawn: null, dirty: true };
      inside.set(entity, its);
      Object.defineProperty(entity.view.motion, "spent", { get: () => docs.aside.parts.length * pieceMs });
      Object.defineProperty(entity, RAW, {
        value: {
          get children() {
            if (its.dirty) Object.assign(its, { dirty: false, drawn: [draws(() => entity.view.render(cx))] });
            return its.drawn;
          },
        },
      });
      return entity;
    };
  const cx = {
    new: (View, props) => {
      assert.ok(!drawing, "a view made during a draw");
      return View.name === "Unseen" ? keeps(new Entity(View, props, cx)) : nested(View, props, cx);
    },
    bind_keys() {},
    notify(entity) {
      if (inside.has(entity)) inside.get(entity).dirty = true;
      else if (entity) page.parts++; // It draws alone, and the page keeps what it has.
      else dirty = true;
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
    const up = docs.doc()?.key, // The other doc of a test that has one is laid out too.
      area = up && find(tree, `scroll-${up}`),
      scroll = docs.scrolls.get(up);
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
          for (const piece of findAll(el, ({ elementId }) => elementId?.startsWith("piece-"))) {
            // A field in both would have the keyboard in the wrong one.
            assert.ok(!now.has(piece.elementId), `${piece.elementId} is on the page and out of sight at once`);
            see(piece, "unseen/");
          }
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
    parts: 0, // How often a view in the page was told to draw.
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
      const fresh = dirty,
        { sized } = docs,
        many = sized.pieces.size;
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
        tree = draws(() => docs.render(cx));
        docs.motion.drawing = drawing;
      }
      const aside = [...inside.values()].some((one) => one.dirty);
      lay(fresh || aside);
      if (docs.sized === sized && sized.pieces.size > many && aside) page.took.push(docs.measurer.view.motion.spent);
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
      tree = draws(() => docs.render(cx));
      lay(true);
    },
    at: (id) => find(tree, id),
    bottom: (piece) => {
      const [top, height] = tops.find((row) => row[2] === docs.boxOf(docs.doc(), piece));
      return top + height - page.scroll().y;
    },
    isUp: (piece) => tops.some((row) => row[2] === docs.boxOf(docs.doc(), piece)),
    resize(width, height) {
      view = height;
      page.at("docs")[RAW].handlers.on_size_change({ width, height: view + 44 }, cx);
    },
    // How many pictures the parts out of sight would have Herdr open.
    pictures: () => {
      const unseen = find(tree, "unseen");
      return unseen ? findAll(unseen, (n) => n.kind === "image").length : 0;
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

// A doc of about 500 parts, 165 of them pictures or tables, as one with a before and after for each thing gets. Set wide it has the list of
// sections step aside for what's wide. Until 2026-12-27 each draw measured all of those before it drew a part, and Herdr cut it off there.
const compared = (piece) =>
  `# Compared\n\n${Array.from({ length: 165 }, (_, i) => `${i % 8 ? "" : `## Part ${i}\n\n`}Line ${i} says what changed.\n\n${piece(i)}\n\nAnd line ${i} why.`).join("\n\n")}\n`;
const PICTURE = (i) => `![What ${i} looks like](pictures/${i}.png)`,
  TABLE = (i) => `| Thing ${i} | Cost |\n| --- | --- |\n| A bench | ${i} |`;
// A page starts with the docs, heights, pictures and place of the one before it, so this lets go of those.
async function forget() {
  const { holdDocs } = await import("./store.js"); // The one every page here shares, which loadMod would give a copy of.
  holdDocs();
  for (const copy of globalThis[Symbol.for("tc-docs.copies")]) copy.letGo();
  holdDocs();
  globalThis.tcKept?.facts.clear();
}
// Set wide, with nothing of the page before it.
async function openWide(text, { size, piece = null, ...laid } = {}) {
  await forget();
  const places = piece
      ? {
          "tc.docs.places": {
            [KEY]: { hash: "an older one", piece, share: 0, words: hash("Line 100 says what changed.") },
          },
        }
      : {},
    page = await open(text, places, laid);
  localStorage.setItem(`wide:${KEY}`, "1");
  if (size)
    for (const [, src] of text.matchAll(/\]\((.*?)\)/g))
      page.docs.images.set(`${KEY}|${src}`, { hash: hash(text), path: src, size });
  return page;
}
for (const [name, piece, size] of [
  ["wide pictures", PICTURE, { width: 1920, height: 1080 }],
  ["small pictures", PICTURE, { width: 300, height: 200 }],
  ["tables", TABLE],
])
  test(`no draw of a long wide doc of ${name} measures more than a few of them before its first part`, async () => {
    const page = await openWide(compared(piece), { size }),
      { docs } = page;
    let measured = 0,
      most = 0;
    for (const name of ["pictureBox", "drawnBlock"]) {
      const its = docs[name];
      docs[name] = function (...asked) {
        measured++;
        return its.apply(this, asked);
      };
    }
    const { inTime } = docs;
    docs.inTime = function (...asked) {
      most = Math.max(most, measured);
      return inTime.apply(this, asked);
    };
    while (!docs.doc() || page.left()) {
      measured = 0;
      await page.frame();
      // A picture that came in had all of them measured again.
      const [id, image] = [...docs.images][0] ?? [];
      if (id) docs.images.set(id, { ...image });
    }
    assert.ok(docs.doc().blocks.length >= 500);
    assert.ok(most > 0 && most <= 20, `one draw measured ${most} of 165`);
  });

test("a long wide doc whose tables or pictures all fit has its list of sections almost at once, also where it was left", async () => {
  for (const piece of [null, 300])
    for (const [made, size] of [[TABLE], [PICTURE, { width: 300, height: 200 }]]) {
      const page = await openWide(compared(made), { size, piece }),
        { docs } = page;
      let without = 0;
      while (!docs.doc() || page.left()) {
        await page.frame();
        if (docs.drawn && docs.listAway === KEY) without++;
      }
      assert.ok(without <= 3, `${without} frames had none, opened at ${piece}`);
      if (piece) assert.ok(page.scroll().y > 0);
    }
});

test("how tall the list of sections is comes from as many headings as fill the page, not from all of them", async () => {
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    read = (most) => {
      let seen = 0;
      const blocks = Array.from({ length: 460 }, (_, i) => ({
        kind: i % 23 ? "h3" : "h2",
        get text() {
          seen++;
          return `Heading ${i}`;
        },
      }));
      const tall = Docs.prototype.listTall.call({ listTalls: new WeakMap() }, { blocks }, most);
      return { tall, seen };
    };
  const { tall, seen } = read(700),
    more = seen - read(1).seen; // Listing them reads each of them either way.
  assert.equal(tall, 700);
  assert.ok(more > 0 && more <= 60, `it measured ${more} of 460`);
});

test("switching a draft keeps its top in place even when its height doubles", async () => {
  let height = 300;
  const page = await openWide(`${long(65)}\n\`\`\`md\n## Draft\n\`\`\`\n\n${long(40)}`, {
    high: (_i, words) => (words.includes("## Draft") ? height : 80),
  });
  await page.measured();
  await page.run(20);
  const piece = page.piece("## Draft");
  page.scroll().y = page.top(piece) - 100;
  page.wheel();
  await page.run(25);
  const before = page.bottom(piece) - height;
  page.at(`draft-${KEY}|${piece}-code`)[RAW].handlers.on_click({}, page.cx);
  height *= 2;
  await page.run(8);
  assert.equal(page.bottom(piece) - height, before);
});

test("a draft is measured out of sight as one piece without opening the picture inside", async () => {
  const page = await openWide(`${long(200)}\n\`\`\`md\n## Draft\n\n${PICTURE(8)}\n\`\`\`\n`, {
    size: { width: 1920, height: 1080 },
  });
  let saw = false;
  await page.until(
    () => page.docs.doc() && !page.left(),
    () => {
      const unseen = page.at("unseen");
      if (unseen && findAll(unseen, (n) => n.arg?.text === "Draft").length) {
        saw = true;
        assert.equal(page.pictures(), 0);
      }
    },
  );
  assert.ok(saw);
  const piece = page.piece("## Draft");
  page.scroll().y = page.top(piece) - 100;
  page.wheel();
  await page.run(5);
  assert.ok(page.at(`frame-${KEY}|${piece}-draft-1`));
});

// Its small ones were most of what a group took, so on a busy computer the draw that measured one of 18 was cut off, and the next tried it
// again (2026-12-27).
test("a group of pictures is measured without its small ones, which are there as soon as it's near the screen", async () => {
  const many = Array.from({ length: 18 }, (_, i) => PICTURE(i)).join("\n"),
    page = await openWide(`${long(200)}\n${many}\n\nThe end.\n`, { size: { width: 1920, height: 1080 } }),
    { docs } = page,
    small = (el) => findAll(el, ({ elementId }) => elementId?.startsWith("group-to-")).length,
    foot = (el) => findAll(el, ({ elementId }) => elementId?.startsWith("foot-"))[0];
  let measured = null;
  while (!docs.doc() || page.left()) {
    await page.frame();
    const unseen = page.at("unseen");
    if (unseen && foot(unseen)) measured = { small: small(unseen), high: style(foot(unseen), "h") };
  }
  assert.ok(measured, "it was measured out of sight");
  assert.equal(measured.small, 0);
  assert.equal(docs.groups.small.size, 18, "their copies are made by the time they show");
  await page.run(2); // The page is drawn once more with the last of the heights.
  page.scroll().y = page.top(docs.doc().blocks.findIndex(({ kind }) => kind === "image") + 1) - 100;
  page.wheel();
  await page.run(5);
  const shown = page.at(`scroll-${KEY}`);
  assert.equal(small(shown), 18);
  assert.equal(style(foot(shown), "h"), measured.high, "nothing moves as it comes in");
});

test("in a pane too narrow for the small ones no copies are made of them", async () => {
  const many = Array.from({ length: 18 }, (_, i) => PICTURE(i)).join("\n"),
    page = await openWide(`${long(60)}\n${many}\n\nThe end.\n`, { size: { width: 1920, height: 1080 } });
  page.docs.width = 480;
  await page.run(2);
  await page.measured();
  assert.equal(page.docs.groups.small.size, 0);
});

test("a draw cut off while it measures leaves the small pictures of whatever is drawn next alone", async () => {
  const page = await openWide(long(5));
  page.docs.groups.measures = page.docs.pairs.measures = true; // Where Herdr stops it, nothing after it runs.
  page.docs.show("home", page.cx);
  await page.run(2);
  assert.equal(page.docs.here(), "home");
  assert.equal(page.docs.groups.measures || page.docs.pairs.measures, false);
});

test("a part scrolled to is never on the page and out of sight at once, which would give its field the keyboard twice", async () => {
  const page = await open(400, {}, { pieceMs: 3 }),
    { docs } = page,
    // What was drawn out of sight last, once the page has room for it: while it scrolls nothing else is drawn there.
    there = () => docs.aside.parts.find((i) => i > 40 && docs.heights.has(`${KEY}|${i}`));
  docs.show(KEY, page.cx);
  for (let i = 0; !there(); i++) {
    assert.ok(i < 600 && page.left(), "the page catches up while there's more to measure");
    await page.frame();
  }
  const part = there(),
    words = docs.doc().blocks[part - 1].text,
    { measurer } = docs;
  page.wheel();
  page.scroll().y = docs.tops(docs.doc())[part] - 300;
  page.cx.notify();
  await page.run(20); // The page model sees that no part is in both.
  assert.ok(page.shows(words));
  assert.notEqual(docs.measurer, measurer, "what was in there is gone");
  await page.measured();
  assert.equal(page.left(), 0);
});

test("the list of sections is there soon after a jump made while a long wide doc opens", async () => {
  const page = await openWide(compared(TABLE)),
    { docs } = page;
  await page.run(3);
  docs.jump(
    docs.doc(),
    docs.doc().blocks.findIndex(({ text }) => text === "Part 104"),
    page.cx,
  );
  let without = 0;
  while (page.left()) {
    await page.frame();
    if (docs.listAway === KEY) without++;
  }
  assert.ok(without <= 8, `${without} frames had none`);
});

test("whether a doc is mostly to look at is settled by a few dozen of its tables", async () => {
  const { forLooking } = await loadMod("tc-docs/looking.js");
  for (const [columns, cell, looks] of [
    [9, "A long name of a column", true],
    [2, "No", false], // Ones that fit are text like the rest.
  ]) {
    const read = new Set(),
      row = (words) => `| ${`${words} | `.repeat(columns)}`,
      tables = Array.from({ length: 165 }, () => ({
        kind: "table",
        get text() {
          read.add(this);
          return [cell, "---", cell].map(row).join("\n");
        },
      }));
    assert.equal(forLooking(tables), looks);
    assert.ok(read.size <= 40, `it read ${read.size} of 165`);
  }
});

test("a long doc of pictures set wide opens where it was read, and stays there while its pictures come in", async () => {
  const line = "Line 100 says what changed.",
    page = await openWide(compared(PICTURE), { piece: 300 }),
    { docs } = page;
  await page.run(8);
  assert.ok(page.left() > 0, "most of it isn't measured yet");
  while (page.left()) {
    assert.ok(page.shows(line));
    assert.ok(!page.blank());
    await page.frame();
  }
  const doc = docs.doc();
  for (const { src } of doc.blocks.filter(({ kind }) => kind === "image")) {
    docs.images.set(`${KEY}|${src}`, { hash: doc.hash, path: src, size: { width: 3840, height: 1000 } });
    page.cx.notify();
    await page.frame();
    assert.ok(page.shows(line));
  }
  await page.run(40);
  assert.equal(docs.listAway, KEY, "the list of sections is out of a wide picture's way");
});

// 2026-12-28: a doc of 559 parts, 224 of them pictures, was cut off about every 200 ms on a full PC. Each step of measuring it drew the whole
// screen again, so on a slow computer that alone took what a draw has. `UNITS` stand for time: what a draw may do in all, whatever the doc.
const UNITS = 36;
for (const [parts, width, from] of [60, 560, 2000].flatMap((parts) =>
  [3200, 1300].flatMap((width) =>
    ["the top", "the middle", "where it's scrolled to"].map((from) => [parts, width, from]),
  ),
))
  test(`a doc of ${parts} parts, half of them pictures, is measured ${width} wide from ${from} without drawing its screen again each time`, async () => {
    const text = Array.from({ length: parts }, (_, i) => (i % 2 ? PICTURE(i) : `Line ${i} of the plan.`)).join("\n\n"),
      isPicture = (i) => i > 0 && i % 2 === 0,
      page = await openWide(`# Plan\n\n${text}\n`, {
        size: { width: 1920, height: 1080 },
        width,
        view: 2066,
        high: (i) => (isPicture(i) ? 900 : 80),
        pieceMs: 3,
      }),
      { docs } = page;
    await page.frame();
    const { blocks } = docs.doc();
    assert.equal(blocks.length, parts);
    if (from !== "the top") {
      docs.jump(docs.doc(), Math.floor(parts * 0.65), page.cx);
      await page.run(45);
    }
    if (from === "where it's scrolled to") {
      page.wheel();
      page.scroll().y += 1200;
      await page.run(12);
    }
    page.took.length = 0;
    let onScreen = 0,
      most = 0,
      frames = 0;
    while ((page.left() || docs.pieces.span?.rest) && frames++ < 6 * parts) {
      const was = page.draws;
      await page.frame();
      if (page.draws > was) onScreen++;
      most = Math.max(most, docs.aside.parts.length);
      assert.ok(!page.pictures(), "no picture is opened only to learn how tall it is");
    }
    assert.equal(page.left(), 0);
    assert.ok(Math.max(...page.took) <= UNITS, `the longest draw did ${Math.max(...page.took)}`);
    // A short doc is all measured by the time a jump is over.
    assert.ok(
      (most > 1 || (parts === 60 && from !== "the top")) && most * 3 <= 12,
      `${most} parts at once out of sight`,
    );
    // The page itself catches up now and then, away from the top with a draw where it was and one where it goes, once as the wheel rests, and never
    // for each step.
    assert.ok(onScreen <= 7 + (2 * frames * FRAME) / 700, `the page was drawn ${onScreen} times in ${frames} frames`);
    await page.run(40); // What came in with the doc settles.
    const { draws } = page;
    await page.run(200);
    assert.equal(page.draws, draws, "nothing is drawn while nothing changes");
  });

test("pictures that are read out of sight wait for the page's next draw, and none of them asks for one", async () => {
  const page = await openWide(compared(PICTURE), { width: 1300, pieceMs: 3 }),
    { docs } = page;
  let asked = 0;
  const { pictureNews } = docs;
  docs.pictureNews = function (cx) {
    asked++;
    return pictureNews.call(this, cx);
  };
  let frames = 0;
  while ((page.left() || docs.pieces.span?.rest) && frames++ < 3000) await page.frame();
  assert.equal(page.left(), 0);
  assert.ok(asked < 12, `${asked} of 165 asked for a draw`); // Those on screen.
  assert.ok(
    page.draws <= 12 + (2 * frames * FRAME) / 700,
    `the page was drawn ${page.draws} times in ${frames} frames`,
  );
  // What came is what's drawn there later.
  docs.jump(docs.doc(), page.piece("Line 120 ") - 1, page.cx);
  await page.run(60);
  assert.ok(page.shows("Line 120 ") && !page.blank());
});

test("a part Herdr never has the time to draw is given a guess after three tries, and the rest is measured all the same", async () => {
  const page = await open(120),
    { docs } = page,
    { view: measurer } = docs.measurer,
    { parts } = measurer;
  let tries = 0;
  // Where Herdr stops a draw nothing after it runs, so what it was at stays noted.
  measurer.parts = (t, cx, motion) => {
    const { onlyTall } = docs;
    docs.onlyTall = (draw) => {
      if (docs.aside.parts.at(-1) === 70) {
        tries++;
        throw new Error("cut off");
      }
      return onlyTall.call(docs, draw);
    };
    try {
      return parts(t, cx, motion);
    } catch {
      return [];
    } finally {
      docs.onlyTall = onlyTall;
    }
  };
  docs.show(KEY, page.cx);
  await page.measured();
  assert.equal(page.left(), 0);
  assert.ok(tries >= 3 && tries < 12, `${tries} tries`);
  await page.run(4);
  page.docs.jump(docs.doc(), 69, page.cx);
  await page.run(30);
  assert.equal(
    docs.heights.get(`${KEY}|70`),
    heightOf(70, docs.doc().blocks[69].text),
    "on screen it says how tall it is",
  );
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

test("after an update, pictures measured at another height of the pane are measured again", async () => {
  const page = await openWide(compared(PICTURE), { width: 1300 });
  await page.measured();
  await page.run(60); // The page has all of it.
  const { docs } = page,
    { default: Docs } = await loadMod("tc-docs/main.js"),
    next = new Docs();
  next.init(null, page.cx);
  next.goOnFrom(docs);
  const [was, now] = [docs, next].map((one) => one.sizes.get(KEY));
  assert.ok(was.height > 0);
  assert.deepEqual([now.height, now.pieces.size], [was.height, was.pieces.size], "it knows which height that was for");
});

test("a part that was cut off once isn't given up on for that later on", async () => {
  const { Pieces } = await loadMod("../shared/page.js"),
    pieces = new Pieces(),
    motion = { spent: 0 };
  let cut = true;
  const go = () => {
    pieces.span = { rest: true, full: true, up: -1, down: 12, all: 13, known: () => false, made: new Map(), news: 0 };
    pieces.where = () => 0;
    const skipped = [];
    try {
      pieces.measure(
        motion,
        () => assert.ok(!cut, "cut off"),
        (i) => skipped.push(i),
      );
    } catch {}
    return skipped;
  };
  // Twice where it can't be drawn, once where it can, and so on: never three in a row.
  for (let i = 0; i < 9; i++) {
    cut = i % 3 < 2;
    assert.deepEqual(go(), []);
  }
  cut = true;
  assert.deepEqual([go(), go(), go(), go()], [[], [], [], [12]]);
});

// Random steps in the middle of a doc that's still being measured, since three reviews in a row found a way to lose the place there
// (2026-12-28). What you read stays where it is through anything but your own moves.
const chance = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const OTHER = "~/.claude/plans/b.md";
// Where a draw is cut off: before the parts, as it picks the place it goes to, and after them.
const CUTS = ["across", "holdForReply", "anchors", "nextRow", "floats", "quoteButton"];
for (const seed of Array.from(
  { length: Number(process.env.RUNS ?? 24) },
  (_, i) => i + 1 + Number(process.env.FROM ?? 0),
))
  test(`what you read stays put through random steps while the rest is measured, seed ${seed}`, async () => {
    const random = chance(seed),
      upTo = (n) => Math.floor(random() * n),
      page = await open(500, {}, { pieceMs: 3, others: { "b.md": long(300).replace("Long", "Other") } }),
      { docs, cx } = page,
      did = [];
    let added = 0;
    docs.show(KEY, cx);
    await page.run(4);
    const move = [
      async () => {
        docs.jump(docs.doc(), page.piece(`Line ${60 + upTo(400)} `) - 1, cx);
        await page.run(50);
      },
      async () => {
        page.wheel();
        const { y, content } = page.scroll();
        page.scroll().y = Math.max(0, Math.min(y + upTo(3000) - 1000, content - TALL)); // It stops at the end of what there is.
        await page.run(2);
      },
    ];
    // What's a third down the view, and where.
    const reads = () => {
      const { y } = page.scroll(),
        { blocks } = docs.doc();
      for (let i = 1; i <= blocks.length; i++)
        if (/^Line/.test(blocks[i - 1].text) && page.isUp(i) && page.bottom(i) > TALL / 3 && y > 0)
          return { words: blocks[i - 1].text, at: page.bottom(i) };
      return null;
    };
    // In Herdr what a switch says to the other panels draws the page.
    const goes = (key) => {
      docs.show(key, cx);
      cx.notify();
    };
    const keep = {
      waits: () => page.run(1 + upTo(60)),
      saves: () =>
        page.save((text) => {
          const line = upTo(500);
          return text.replace(`Line ${line} `, `New ${added++}, just now.\n\nLine ${line} `);
        }),
      home: async () => {
        goes("home");
        await page.run(1 + upTo(30));
        goes(KEY);
      },
      other: async () => {
        goes(OTHER);
        await page.run(1 + upTo(60));
        goes(KEY);
      },
      widens: () => page.resize(1300 + upTo(300), TALL),
    };
    // Where Herdr cuts a draw off nothing after that runs, and what was on screen stays there.
    let cut = null,
      last = null,
      inDraw = false;
    const { render } = docs;
    docs.render = function (cx) {
      try {
        inDraw = true;
        return (last = render.call(this, cx));
      } catch (e) {
        if (e.message !== "cut off") throw e;
        return last;
      } finally {
        inDraw = false;
      }
    };
    for (const at of CUTS) {
      const own = docs[at];
      docs[at] = function (...asked) {
        if (inDraw && cut === at) {
          cut = null;
          throw new Error("cut off");
        }
        return own.apply(this, asked);
      };
    }
    // On by a little with the wheel, which moves what's read by as much and no more.
    const nudge = (was) => {
      if (!page.at(`scroll-${KEY}`)) return; // The draw that brings it back was cut off, so another page is still up.
      const { y, content } = page.scroll(),
        to = Math.max(1, Math.min(y + upTo(120) - 60, content - TALL));
      page.wheel();
      page.scroll().y = to;
      was.at -= to - y;
    };
    Object.assign(keep, {
      "saves while away": async () => {
        goes(upTo(2) ? "home" : OTHER);
        await page.run(1 + upTo(20));
        await keep.saves();
        await page.run(upTo(20));
        goes(KEY);
      },
      // Something else has the page drawn in the same frame, before it has seen the wheel.
      "scrolls and draws": (was) => {
        nudge(was);
        page.redraw();
      },
      "scrolls over a draw that's cut off": async (was) => {
        nudge(was);
        cut = CUTS[upTo(CUTS.length)];
        cx.notify();
        await page.run(1);
        nudge(was);
        await page.run(30);
        cut = null;
      },
      // Nothing of a draw that was cut off counts, whatever comes next, or it would be taken for what's on screen.
      "leaves after a draw that's cut off": async () => {
        await cuts();
        goes(upTo(2) ? "home" : OTHER);
        await page.run(1 + upTo(60));
        cut = null;
        goes(KEY);
      },
      "saves after a draw that's cut off": async (was) => {
        await cuts();
        if (upTo(2)) nudge(was);
        await (upTo(2) ? keep.saves() : keep["takes text out"](was));
        await page.run(30);
        cut = null;
      },
      "scrolls and saves": async (was) => {
        nudge(was);
        await page.run(upTo(4));
        await keep["takes text out"](was);
      },
      // Not the lines around the one you read, which would have to go somewhere else.
      "takes text out": (was) =>
        page.save((text) => {
          const lines = text.split("\n\n"),
            read = lines.findIndex((line) => line.trim() === was.words.trim()),
            from = 2 + upTo(lines.length - 20);
          assert.ok(read > 0);
          return lines.filter((_line, i) => Math.abs(i - read) < 15 || i < from || i >= from + 12).join("\n\n");
        }),
    });
    const cuts = async () => {
      for (let i = 0; i < 1 + upTo(3); i++) {
        cut = CUTS[upTo(CUTS.length)];
        cx.notify();
        await page.run(1);
      }
    };
    const names = Object.keys(keep);
    await move[0]();
    for (let round = 0; round < 5; round++) {
      if (random() < 0.6) await move[1]();
      else if (random() < 0.3) await move[0]();
      await page.run(12 + upTo(20)); // At rest, and measuring goes on.
      const was = reads();
      if (!was) continue;
      for (let i = 0; i < 1 + upTo(3); i++) {
        const name = names[upTo(names.length)];
        did.push(name);
        await keep[name](was);
        await page.run(upTo(40));
      }
      await page.run(20);
      // A draw with no time left for all of where it goes leaves the rest of it for the next one.
      if (!page.isUp(page.piece(was.words))) await page.run(2);
      const piece = page.piece(was.words),
        now = page.isUp(piece) ? page.bottom(piece) : null; // Null where it isn't even drawn.
      assert.ok(
        now !== null && Math.abs(now - was.at) <= 2,
        `${was.words.slice(0, 9)} was at ${was.at} and is at ${now}, after ${did.join(", ")}`,
      );
      did.push("|");
    }
    await page.measured();
    await page.run(60);
    assert.equal(page.left(), 0);
    const { draws } = page;
    await page.run(60);
    assert.equal(page.draws, draws, "at rest it draws nothing");
  });

test("the wheel just as a doc opens leaves the place you left it at where it opens, also after a draw that's cut off", async () => {
  const text = Array.from({ length: 400 }, (_, i) => `Line ${i} says what changed.`).join("\n\n"),
    at = [];
  for (const how of ["nothing", "the wheel", "a cut and the wheel"]) {
    const page = await openWide(`# Plan\n\n${text}\n`, { piece: 102, pieceMs: 1 }),
      { docs, cx } = page;
    await page.run(1);
    assert.equal(docs.held?.down, null, "it's on its way there");
    if (how === "a cut and the wheel") {
      const { anchors } = docs;
      docs.anchors = () => {
        throw new Error("cut off");
      };
      assert.throws(() => docs.render(cx), /cut off/);
      docs.anchors = anchors;
    }
    if (how !== "nothing") page.wheel(); // What a trackpad still had in it, too little to move the page.
    await page.run(150);
    const line = page.piece("Line 100 says");
    assert.ok(page.isUp(line), how);
    at.push(page.bottom(line));
  }
  assert.deepEqual(at, [at[0], at[0], at[0]]);
});

test("the box you type in is where it stands on screen, not where a draw that was cut off had it", async () => {
  const page = await open(500, {}, { pieceMs: 3 }),
    { docs, cx } = page;
  docs.show(KEY, cx);
  await page.run(4);
  docs.jump(docs.doc(), page.piece("Line 300 ") - 1, cx);
  await page.run(50);
  const box = () => page.piece("Line 303 ");
  docs.comments.typingAt = () => box() - 1;
  while (!([...(docs.learnt.get(KEY)?.keys() ?? [])].filter((i) => i < box()).length > 1)) await page.frame();
  const { across } = docs,
    stands = docs.typedAt(docs.doc()).down;
  docs.across = () => {
    throw new Error("cut off");
  };
  assert.throws(() => docs.render(cx), /cut off/);
  docs.across = across;
  assert.equal(docs.typedAt(docs.doc()).down, stands);
});

test("a doc is measured to its end though Herdr dropped the timers that make the next view for it", async () => {
  const page = await open(300, {}, { pieceMs: 3 }),
    { docs, cx } = page;
  docs.show(KEY, cx);
  await page.run(8);
  assert.ok(page.left() > 0);
  const old = [docs.measurer, docs.spare],
    dropped = { ...cx, timer: { ...cx.timer, after() {} } };
  docs.swapMeasurer(dropped);
  docs.swapMeasurer(dropped);
  cx.notify();
  await page.measured();
  await page.run(60);
  assert.equal(page.left(), 0);
  assert.deepEqual(
    old.map(({ gone }) => gone),
    [true, true],
    "what it had before is let go of",
  );
});

// A before and an after, one over the other, is a view of its own. Drawn again after each step of a scroll, they had Herdr lay the page out twice.
for (const view of [800, 2160])
  test(`a doc of before and after pictures draws none of them again while it's scrolled, ${view} high`, async () => {
    await forget();
    const pairs = Array.from(
        { length: 30 },
        (_, i) => `![Before: a ${i}](a${i}.png) ![After: b ${i}](b${i}.png)\n\nWhat changed in ${i}.`,
      ),
      size = { width: 1600, height: 900 },
      page = await open(
        `# Pictures\n\n${pairs.join("\n\n")}\n`,
        {},
        { view, high: (i, words) => (i ? (words ? 44 : 420) : 300) },
      ),
      { docs, cx } = page,
      doc = docs.doc();
    for (const { src } of doc.blocks)
      if (src) docs.images.set(`${doc.key}|${src}`, { hash: doc.hash, path: `docs-images/${src}`, size });
    cx.notify();
    await page.measured();
    await page.run(40);
    const steps = 50;
    Object.assign(page, { draws: 0, parts: 0 });
    for (let i = 0; i < steps; i++) {
      page.wheel();
      page.scroll().y += 60;
      await page.frame();
    }
    assert.ok(page.draws > 5, "it drew what came in");
    assert.ok(docs.pairs.views.views.size, "each in a view of its own");
    // Once in two seconds they're drawn all the same, so nothing in them stays old for long.
    const most = 4 + Math.ceil((steps * FRAME) / 2000) * (2 * Math.ceil(view / 420) + 2);
    assert.ok(page.parts <= most, `${page.parts} draws of its pairs in ${page.draws} of the page`);
    page.parts = 0;
    await page.run(40);
    assert.ok(page.parts > 0, "and as it's over");
    Object.assign(page, { draws: 0, parts: 0 });
    await page.run(60);
    assert.deepEqual([page.draws, page.parts], [0, 0], "then nothing draws");
  });
