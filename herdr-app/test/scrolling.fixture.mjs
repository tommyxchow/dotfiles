import assert from "node:assert/strict";
import { tempFolder } from "./temp-folder.mjs";
import { host, loadMod, nested, find, findAll, kids, style } from "./fake-host.mjs";
import { RAW } from "./fake-modules/gpui-kit.mjs";
import { hash } from "../shared/markdown.js";

// A long doc read while it's still being measured, in a page laid out as Herdr does it: each piece has a height that
// the page hears once it's drawn, and a scroll it asks for lands a frame later. The other tests set heights by hand,
// so nothing in them sees what one does to the other.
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
  // Every load, including a save, looks on the real disk for which program wrote the doc.
  // Its reply asks for a draw. Finish those reads within the frame or that draw can land
  // among the ones counted at rest (seed 13 on a slow disk).
  const history = [],
    { harnesses } = docs,
    { learn } = harnesses;
  harnesses.learn = (...args) => {
    const reading = learn.apply(harnesses, args);
    history.push(reading);
    return reading;
  };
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
      if (history.length) await Promise.all(history.splice(0));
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

// A doc of about 500 parts, 165 of them pictures or tables, as one with a before and after for each thing gets. Set wide it has the list of
// sections step aside for what's wide. Until 2026-12-27 each draw measured all of those before it drew a part, and Herdr cut it off there.
const compared = (piece) =>
  `# Compared\n\n${Array.from({ length: 165 }, (_, i) => `${i % 8 ? "" : `## Part ${i}\n\n`}Line ${i} says what changed.\n\n${piece(i)}\n\nAnd line ${i} why.`).join("\n\n")}\n`;
const PICTURE = (i) => `![What ${i} looks like](pictures/${i}.png)`,
  TABLE = (i) => `| Thing ${i} | Cost |\n| --- | --- |\n| A bench | ${i} |`;
// A page starts with the docs, heights, pictures and place of the one before it, so this lets go of those.
async function forget() {
  const { holdDocs } = await import("../mods/tc-docs/store.js"); // The one every page here shares, which loadMod would give a copy of.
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

export { TALL, FRAME, PIECE_MS, clock, KEY, long, open, settled, forget, openWide, heightOf, compared, PICTURE, TABLE };
