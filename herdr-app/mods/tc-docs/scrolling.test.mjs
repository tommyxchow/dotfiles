// A long doc read while it's still being measured, in a page laid out as Herdr does it: each piece has a height that
// the page hears once it's drawn, and a scroll it asks for lands a frame later. The other tests set heights by hand,
// so nothing in them sees what one does to the other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tempFolder } from "../../test/temp-folder.mjs";
import { host, loadMod, find, findAll, kids, style } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";

const TALL = 800, FRAME = 16, PIECE_MS = 0.6;
let clock = 1.8e12;
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...args) { if (args.length) super(...args); else super(clock); } static now() { return clock; } };
const settle = () => new Promise((resolve) => setImmediate(resolve));
const PLANS = "/fake/home/.claude/plans", KEY = "~/.claude/plans/a.md";
const high = (i, words) => (i ? 30 + (words.length % 5) * 20 : 300);
const long = (lines) => `# Long\n\nIntro.\n\n${Array.from({ length: lines }, (_, i) => `${i % 20 ? "" : `## Part ${i}\n\n`}Line ${i} ${"word ".repeat(1 + (i % 9))}`).join("\n\n")}\n`;

async function open(lines, shared = {}) {
  const files = { "a.md": long(lines) }; let saves = 0;
  host.reset({ shared, appHome: tempFolder("docs-scroll-"), window: { platform: "windows", visible: true }, spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }] }],
    exec: async () => ({ code: 0, stderr: "", stdout: `${1.79e12 + saves} ${files["a.md"].length} ${PLANS}/a.md` }), readTextFile: async (path) => files[path.slice(PLANS.length + 1)] ?? null });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  let timers = [], dirty = true, tree = null, known = new Map(), asked = null, tops = [];
  const cx = { notify() { dirty = true; }, stop_propagation() {}, open_url() {}, write_to_clipboard() {}, theme: () => ({ appearance: "dark", colors: {}, spacing: {}, radius: {}, typography: { mono: "M", mono_md: { size: 13 } } }) };
  const after = (ms, fn) => timers.push({ at: clock + ms, fn }), every = [];
  Object.assign(cx, { sleep: (ms) => new Promise((resolve) => after(ms, resolve)), spawn: (fn) => { fn(cx); }, focus_handle: () => ({ focus() {}, is_focused: () => false }), timer: { every: (ms, fn) => every.push({ ms, next: clock + ms, fn }), after: (ms, fn) => after(ms, () => fn(cx)) } });
  const docs = new Docs(); docs.init(null, cx); docs.born = Infinity; await settle();
  Object.assign(docs, { width: 1400, height: TALL + 44 });
  Object.defineProperty(docs.motion, "spent", { get: () => 4 + docs.sized.drawn.length * PIECE_MS });
  const words = (i) => (i ? docs.doc().blocks[i - 1].text ?? "" : "");
  const lay = (fresh) => {
    const area = docs.doc() && find(tree, `scroll-${KEY}`), scroll = docs.scrolls.get(KEY);
    if (!area) { known = new Map(); return; }
    scroll.scroll_to_item = (i) => { asked = i; };
    scroll.viewport = TALL; tops = [];
    let y = 0; const now = new Map(), says = [];
    const see = (el, path = "") => { const i = Number(el.elementId.split("|").at(-1)), h = high(i, words(i)); now.set(path + el.elementId, h); if (known.get(path + el.elementId) !== h) says.push([el, h]); return h; };
    kids(area).filter(Boolean).forEach((el, i) => {
      if (!i) { tops.push(el.elementId === "scroll-anchor" ? [style(el, "top"), style(el, "h")] : [0, 0]); return; }
      if (el.elementId === "unseen") { for (const piece of kids(kids(el)[0])) see(piece, "unseen/"); return; }
      const h = el.elementId?.startsWith("piece-") ? see(el) : style(el, "h") ?? 0;
      tops.push([y, h, el.elementId]); y += h;
    });
    scroll.content = Math.max(y, tops[0][0] + tops[0][1]);
    if (asked !== null) { const [top, h] = tops[asked]; asked = null; if (top < scroll.y) scroll.y = top; else if (top + h > scroll.y + TALL) scroll.y = top + h - TALL; }
    scroll.y = Math.max(0, Math.min(scroll.y, scroll.content - TALL));
    if (fresh) { known = now; for (const [el, height] of says) el[RAW].handlers.on_size_change?.({ width: 700, height }, cx); }
  };
  const page = { docs, cx, draws: 0,
    async frame() {
      clock += FRAME;
      for (const one of every) if (clock >= one.next) { one.next = clock + one.ms; one.fn(cx); }
      const due = timers.filter((one) => one.at <= clock); timers = timers.filter((one) => one.at > clock);
      for (const { fn } of due) fn();
      await settle();
      const fresh = dirty;
      if (fresh) { dirty = false; page.draws++; tree = docs.render(cx); }
      lay(fresh); await settle();
    },
    async run(frames) { for (let i = 0; i < frames; i++) await page.frame(); },
    async measured() { let frames = 0; while (page.left() && frames < 2000) { await page.frame(); frames++; } return frames; },
    left: () => docs.doc().blocks.length + 1 - docs.sized.pieces.size,
    scroll: () => docs.scrolls.get(KEY),
    holds: (input) => findAll(tree, (n) => n.arg === input).length > 0,
    wheel: () => find(tree, `scroll-${KEY}`)[RAW].handlers.on_scroll_wheel({}, cx),
    piece: (text) => docs.doc().blocks.findIndex((block) => block.text?.includes(text)) + 1,
    top: (piece) => Array.from({ length: piece }, (_, i) => high(i, words(i))).reduce((sum, h) => sum + h, 0),
    // Whether a piece is on screen, by where it really is.
    shows: (text) => { const id = `piece-${KEY}|${page.piece(text)}`, { y } = page.scroll(); return tops.some(([top, h, el]) => el === id && top < y + TALL && top + h > y); },
    // Whether part of the screen is an empty gap where pieces should be.
    blank: () => { const { y } = page.scroll(); return tops.slice(1).some(([top, h, el]) => h && !el?.startsWith("piece-") && top < y + TALL && top + h > y); },
    // Reading a doc takes a few steps with a wait between, so frames go by while it loads.
    async until(done, check = () => {}) { for (let i = 0; !done(); i++) { assert.ok(i < 100, "it loads"); await page.frame(); check(); } },
    // `check` sees every frame until it's loaded, the last of which is the first with the new text.
    async save(change, check) { files["a.md"] = change(files["a.md"]); saves++; let over = false; docs.load(cx).then(() => { over = true; }); await page.until(() => over, check); dirty = true; } };
  await page.until(() => docs.doc(KEY)); page.draws = 0;
  if (docs.here() !== KEY) docs.show(KEY, cx);
  return page;
}
const settled = async (lines) => { const page = await open(lines); await page.measured(); await page.run(40); return page; };

test("Find opens on a doc longer than it reads at once, and is right as soon as it's read", async () => {
  const page = await settled(1200);
  page.docs.openFind(); page.cx.notify();
  await page.run(20); // A draw that throws fails here, as it did before Find had read anything.
  page.docs.look("Line 900 ", page.cx); await page.run(60);
  assert.ok(page.shows("Line 900 "));
});

test("Find goes to its match and stays there while the doc is measured", async () => {
  for (const wait of [1, 3, 15]) {
    const page = await open(400); await page.run(wait);
    assert.ok(page.left() > 0);
    page.docs.openFind(); page.docs.look("Line 390 ", page.cx); await page.run(200);
    assert.ok(page.shows("Line 390 "), `typed ${wait} frames after it opened`);
  }
  const page = await settled(400);
  page.docs.openFind(); page.docs.look("Line 390 ", page.cx); await page.run(60);
  await page.save((text) => text.replace("Intro.", "Intro, reworded.")); await page.run(3);
  assert.ok(page.left() > 0);
  page.docs.look("Line 200 ", page.cx); await page.run(200);
  assert.ok(page.shows("Line 200 "), "after a save");
});

test("a jump made just after a doc opens gets to its section", async () => {
  const page = await open(400); await page.run(3);
  const at = page.piece("Part 380");
  page.docs.jump(page.docs.doc(), at - 1, page.cx); await page.run(200);
  assert.equal(page.scroll().y, page.top(at));
});

test("a drag of the scrollbar while a doc is measured isn't pulled back", async () => {
  const page = await settled(400), scroll = page.scroll();
  scroll.y = page.top(page.piece("Line 200 ")); await page.run(60);
  await page.save((text) => text.replaceAll("word", "words")); await page.run(5);
  assert.ok(page.left() > 0);
  scroll.y += 60; await page.frame(); // Heights that had just come in above move the page along with its text, once.
  for (let i = 1; i < 60; i++) { const to = scroll.y += 60; await page.frame(); assert.ok(Math.abs(scroll.y - to) <= 5, `frame ${i}: ${to} became ${scroll.y}`); }
});

// As after Herdr was closed with the doc at that line.
async function reopened(lines, line) {
  const page = await settled(lines), top = page.top(page.piece(line)), scroll = page.scroll();
  assert.equal(scroll.y, 0, "a doc opened for the first time stays at its top");
  scroll.y = top; await page.run(60);
  page.docs.show(null, page.cx); await page.run(5);
  scroll.y = 0; scroll.viewport = 0; page.docs.heights.clear(); page.docs.sizes.clear(); page.docs.sized = { pieces: new Set(), drawn: [] }; page.docs.laidOut = null;
  page.docs.show(KEY, page.cx);
  return { page, scroll, top };
}

test("a long doc opened where it was left is there at once, never shows anywhere else, and is measured about as fast as from its top", async () => {
  const { page, scroll, top } = await reopened(1200, "Line 600 ");
  let there = 0, frames = 0;
  for (; page.left() && frames < 2000; frames++) { await page.frame(); if (page.shows("Line 600 ")) there++; else assert.equal(there, 0, `frame ${frames} shows another part`); }
  assert.ok(frames - there < 10, `there after ${frames - there} frames`);
  const fresh = await (await open(1200)).measured();
  assert.ok(frames < fresh * 1.5, `${frames} frames, against ${fresh} from the top`);
  assert.ok(Math.abs(scroll.y - top) < 2);
});

test("scrolling a long doc that's still being measured goes as far as the wheel or the scrollbar did", async () => {
  for (const wait of [8, 15, 25, 44]) for (const [by, wheel] of [[100, true], [-100, true], [30, false]]) {
    const { page, scroll, top } = await reopened(400, "Line 200 "); await page.run(wait);
    assert.ok(page.left() > 0);
    if (wheel) page.wheel();
    scroll.y += by; await page.frame(); await page.measured(); await page.run(60);
    assert.equal(scroll.y - top, by, `${wheel ? "wheel" : "drag"} at frame ${wait}`);
  }
});

test("a turn of the wheel before a reopened doc has got to its place doesn't leave it at the top", async () => {
  const { page, scroll, top } = await reopened(400, "Line 200 "); await page.run(2);
  assert.equal(scroll.y, 0);
  page.wheel(); scroll.y += 100; await page.measured(); await page.run(60);
  assert.ok(Math.abs(scroll.y - top) < 2, `${scroll.y}`);
});

test("what's on screen stays drawn on every frame of a resize and after a save", async () => {
  const page = await settled(400), scroll = page.scroll();
  scroll.y = page.top(page.piece("Line 200 ")); await page.run(60);
  assert.ok(!page.blank());
  for (const width of [1380, 1360, 1340, 1320]) {
    page.docs.width = width; page.cx.notify(); await page.frame();
    assert.ok(!page.blank(), `at ${width}`);
  }
  await page.measured(); await page.run(40);
  await page.save((text) => text.replace("Intro.", "Intro, reworded."), () => assert.ok(!page.blank(), "while it loads"));
  for (let i = 0; i < 20; i++) { await page.frame(); assert.ok(!page.blank(), `${i} frames after a save`); }
});

test("scrolling away from a match near the top of a doc still being measured isn't pulled back", async () => {
  for (const by of ["the wheel", "the scrollbar"]) {
    const page = await open(1200), scroll = page.scroll(); await page.run(10);
    scroll.y = 3000; await page.run(5);
    page.docs.openFind(); page.docs.look("Intro", page.cx); await page.run(20);
    assert.ok(page.left() > 0 && scroll.y === 0, `at the match, ${scroll.y}`);
    for (let i = 1; i <= 20; i++) {
      if (by === "the wheel") page.wheel();
      scroll.y += 60; await page.run(2);
      assert.equal(scroll.y, i * 60, `turn ${i} of ${by}`);
    }
  }
});

test("a doc opened from a search in the list goes to its match, however long it is", async () => {
  const page = await open(1200); page.docs.show(null, page.cx); await page.run(5);
  page.docs.query = "Line 900 "; page.docs.openFound({ doc: page.docs.docs.find((doc) => doc.key === KEY), inText: true }, page.cx);
  await page.run(300);
  assert.ok(page.docs.search.open && page.shows("Line 900 "));
});

test("a page at rest draws nothing, with a picture open too", async () => {
  const page = await settled(100);
  let drawn = page.draws; await page.run(120); assert.ok(page.draws - drawn <= 1, `${page.draws - drawn} draws`);
  page.docs.pieces.movedAt = Date.now(); page.docs.comments.over = 3; page.cx.notify(); await page.frame();
  page.docs.openImage({ path: "/x.png", size: { width: 900, height: 500 }, alt: "x" }); page.cx.notify(); await page.run(30);
  drawn = page.draws; await page.run(120);
  assert.ok(page.draws - drawn <= 1, `${page.draws - drawn} draws under a picture`);
});

// The sub-headings folding in "On this page" just now, by their section's words.
const folding = (page) => { const { blocks } = page.docs.doc(); return [...page.docs.motion.folds?.keys?.() ?? []].filter((id) => id.startsWith("under-")).map((id) => blocks[Number(id.split("|").at(-1))]?.text); };
const parts = (lines) => `# Long\n\nIntro.\n\n${Array.from({ length: lines }, (_, i) => `${i % 20 ? "" : `## Part ${i}\n\n### Sub ${i}a\n\nx\n\n### Sub ${i}b\n\n`}Line ${i} ${"word ".repeat(1 + (i % 9))}`).join("\n\n")}\n`;
test("a save leaves \"On this page\" as it was: the same section marked, with nothing folding", async () => {
  const page = await settled(400); await page.save(() => parts(400)); await page.measured(); await page.run(80);
  const marked = () => page.docs.doc().blocks[page.docs.drawnSection.section]?.text;
  for (const change of [(text) => text.replace("Intro.", "Intro.\n\nOne more line."), (text) => `${text}\n\nOne more at the end.\n`]) {
    page.scroll().y = page.top(page.piece("Line 198 ")); await page.run(80);
    const was = marked(); assert.match(was, /Part 180/);
    await page.save(change, () => assert.deepEqual([marked(), folding(page)], [was, []], "while it loads"));
    for (let i = 0; i < 60; i++) { await page.frame(); assert.deepEqual([marked(), folding(page)], [was, []], `${i} frames after the save`); }
    await page.measured(); await page.run(40);
  }
});

test("a doc stays where it was in the view while its Find box is typed in and Docs is reloaded", async () => {
  const was = await settled(400), top = was.top(was.piece("Line 200 ")), { input } = was.docs.search;
  was.docs.openFind(); input.listeners.focus({}, was.cx); was.scroll().y = top; await was.run(60);
  input.set_value("Line 3"); // Not looked for yet, which would take the page along.

  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  const now = await open(400); await now.measured(); await now.run(60);
  assert.equal(now.docs.search.input.value(), "Line 3");
  assert.ok(Math.abs(now.scroll().y - top) < 2, `${now.scroll().y}, from ${top}`);
});

test("Find goes on after a reload from the match it was on", async () => {
  const was = await settled(400), { input } = was.docs.search;
  was.docs.openFind(); input.listeners.focus({}, was.cx); input.set_value("Line"); input.listeners.change({}, was.cx); await was.run(20);
  for (let i = 0; i < 40; i++) input.listeners.submit({}, was.cx);
  await was.run(60); const { at } = was.docs.search, { y } = was.scroll(); assert.ok(at >= 40);

  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  const now = await open(400); await now.measured(); await now.run(60);
  assert.ok(Math.abs(now.scroll().y - y) < 2, `${now.scroll().y}, from ${y}`);
  assert.equal(now.docs.search.goesOn, null, "once, so new words start from the view again");
  now.docs.search.input.listeners.submit({}, now.cx);
  assert.equal(now.docs.search.at, at + 1);
});

test("a comment scrolled out of view goes on after a reload, in a box that's drawn before it gets the keyboard", async () => {
  const was = await settled(400), at = was.piece("Line 200 "), { comments } = was.docs;
  was.scroll().y = was.top(at); await was.run(60);
  comments.open(was.docs.doc(), at - 1); comments.input.listeners.focus({}, was.cx); comments.input.set_value("Half a"); comments.input.listeners.change({}, was.cx); await was.run(20);
  was.wheel(); was.scroll().y = was.top(was.piece("Line 300 ")); await was.run(20);
  assert.ok(was.holds(comments.input), "drawn while it has the keyboard, though out of view");

  globalThis[Symbol.for("tc.typing")]["tc-docs"].box.by = null; // A test's copies share the build that says so.
  const now = await open(400, host.state.shared), { input } = now.docs.comments; let had = 0;
  for (let i = 0; i < 200; i++) { await now.frame(); if (InputState.focused === input) { had++; assert.ok(now.holds(input), `frame ${i}`); } }
  assert.ok(had > 100); assert.equal(input.value(), "Half a");
});
