import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, find, kids, style, text } from "../test/fake-host.mjs";
import { div } from "../test/fake-modules/gpui-kit.mjs";

const { Motion, NO_FILL, SEEN, foldArrow, lit, setStill } = await loadMod("../shared/motion.js");
const theme = { hover: "#111", selected: "#222" };

const pressed = (node) => { let bg; for (const [name, args] of node.calls) if (name === "active") args[0]({ bg: (color) => { bg = color; } }); return bg; };

// A view's motion, with a clock that runs what is due when told to.
function moving() {
  const motion = new Motion(), waits = [], cx = { notify() {}, spawn() {}, timer: { after: (_ms, fn) => waits.push(fn) } };
  return { motion, cx, on: () => motion.on(theme, cx), next: () => waits.shift()(cx) };
}

test("a row lights up under the pointer, and one that went away there comes back unlit", () => {
  const m = moving(), draw = () => style(find(lit(m.on(), "a", div()), "a-lit"), "opacity");
  assert.equal(draw(), 0);
  find(lit(m.on(), "a", div()), "a-lit").handlers.on_hover(true, m.cx);
  assert.equal(draw(), 1);
  m.on(); m.on(); // A page without it.
  assert.equal(draw(), 0);
});

test("a picked row, which has its own fill, stays as it is under the pointer and pressed", () => {
  const m = moving(), layer = (color) => find(lit(m.on(), "a", div(), { color }), "a-lit");
  assert.deepEqual([style(layer(NO_FILL), "bg"), pressed(layer(NO_FILL)), pressed(layer("#111"))], [NO_FILL, NO_FILL, "#222"]);
});

test("a section opens to the height its rows measure, and its rows stay until it has closed", () => {
  const m = moving(), draw = (open) => { m.on(); return div().children(m.motion.folded("s", open, () => ["row"])); };
  const tall = (el) => style(find(el, "s-fold"), "h");
  m.motion.fold("s", true, m.cx);
  assert.equal(tall(draw(true)), 0);
  find(draw(true), "s-folded").handlers.on_size_change({ height: 80 }, m.cx);
  assert.equal(tall(draw(true)), 80);
  m.next(); assert.equal(tall(draw(true)), 80);
  m.next(); assert.equal(tall(draw(true)), undefined, "then it's as tall as its rows are");
  m.motion.fold("s", false, m.cx);
  assert.equal(tall(draw(false)), 80); m.next(); assert.equal(tall(draw(false)), 0); assert.equal(text(draw(false)), "row");
  m.next(); assert.equal(text(draw(false)), "");
});

test("the rows of a list that scrolls to one are its own children, and in a fold only while they move", () => {
  const m = moving(), draw = () => m.motion.spread("list", open, () => [div().id("a"), div().id("b")]).map((el) => el.elementId);
  let open = true;
  assert.deepEqual(draw(), ["a", "b"]);
  open = false; m.motion.fold("list", open, m.cx, 60);
  assert.deepEqual(draw(), ["list-fold"]);
  assert.equal(style(m.motion.spread("list", open, () => [])[0], "h"), 60, "from the height it's told, since nothing measured it");
  m.next(); m.next();
  assert.deepEqual(draw(), []);

  m.motion.fold("list", open, m.cx, 5000);
  assert.equal(style(m.motion.spread("list", open, () => [])[0], "h"), 900, "and from what a window shows of a long one, or most of the move would be out of sight");

  // As tall as it is once the window has room for it, though its rows report nothing when that grows.
  m.next(); m.next();
  m.motion.fold("list", true, m.cx);
  kids(m.motion.spread("list", true, () => [])[0])[0].handlers.on_size_change({ height: 1300 }, m.cx);
  m.next(); m.next();
  globalThis.window = { viewport_size: () => ({ height: 1400 }) };
  try { m.motion.fold("list", false, m.cx); assert.equal(style(m.motion.spread("list", false, () => [])[0], "h"), 1300); } finally { delete globalThis.window; }
});

test("an arrow points right while what it opens is closed, and down while it's open", () => {
  const shows = (open) => ["0", "1"].filter((i) => style(find(foldArrow("arrow", open), `arrow-${i}`), "opacity") === 1).map((i) => kids(find(foldArrow("arrow", open), `arrow-${i}`))[0].arg.split("/").at(-1));
  assert.deepEqual([shows(false), shows(true)], [["chevron-right.svg"], ["chevron-down.svg"]]);
});

test("parts that open as one all start from shut, one of them as tall as it stays, and go to what each measured", () => {
  const m = moving(), box = (id, low) => { m.on(); const part = m.motion.part("q", id, true, low); return style(part.box(div()), "h"); };
  m.motion.fold("q", true, m.cx);
  m.motion.part("q", "a", true).inside(div()).handlers.on_size_change({ height: 80 }, m.cx);
  assert.deepEqual([box("a", 60), box("b")], [60, 0]);
  m.next();
  assert.deepEqual([box("a", 60), box("b")], [80, 0], "one not measured yet waits");
  m.next();
  assert.deepEqual([box("a", 60), m.motion.part("q", "a", false)], [undefined, null]);
});

test("what an answer closes is ready a draw before, goes from one draw, and stays when it didn't go", () => {
  const m = moving(), at = () => { m.on(); const part = m.motion.part("q", "a", false, 60); return part && [style(part.box(div()), "h"), style(part.fades(div()), "opacity"), style(part.comes(div()), "opacity")]; };
  m.motion.part("q", "a", true).inside(div()).handlers.on_size_change({ height: 100 }, m.cx);
  m.motion.ready("q");
  assert.deepEqual(at(), [100, 1, 0], "all there still");
  m.motion.stays("q");
  assert.equal(at(), null);
  m.motion.ready("q"); m.motion.fold("q", false, m.cx);
  assert.deepEqual(at(), [60, 0, 1], "every target at once");
  // A picture between two choices goes with them, from as tall as it was.
  const between = () => { m.on(); const [el] = m.motion.folded("p", false, () => [div()]); return [style(el, "h"), style(find(el, "p-folded"), "opacity")]; };
  find(m.motion.folded("p", true, () => [div()])[0], "p-folded").handlers.on_size_change({ height: 80 }, m.cx);
  m.motion.ready("p"); assert.deepEqual(between(), [80, 1]);
  m.motion.fold("p", false, m.cx); assert.deepEqual(between(), [0, 0]);
  m.motion.ready("q"); m.motion.stays("q");
  assert.deepEqual(at(), [60, 0, 1], "a draw in the middle changes none of them");
  m.next();
  assert.equal(at(), null);
});

test("with less motion an answer only fades, and closes once it has", () => {
  const m = moving(); setStill(true);
  try {
    m.motion.part("q", "a", true).inside(div()).handlers.on_size_change({ height: 100 }, m.cx);
    m.motion.ready("q"); m.motion.fold("q", false, m.cx); m.on();
    const part = m.motion.part("q", "a", false, 60);
    assert.deepEqual([style(part.box(div()), "h"), style(part.fades(div()), "opacity")], [100, 0]);
    m.next();
    assert.equal(m.motion.part("q", "a", false, 60), null);
  } finally { setStill(false); }
});

test("an item that leaves a list shows its check, then folds away in its place, unless it comes back or the list wasn't on screen", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  const m = moving(), on = {}, a = { key: "a" }, b = { key: "b" }, c = { key: "c" };
  // "+" shows its check, "-" is closing up.
  const list = (...items) => m.motion.leaving("l", items, m.cx, on).map(({ item, open, done }) => item.key + (done && open ? "+" : open ? "" : "-")).join("");
  list(a, b, c);
  assert.equal(list(a, c), "ab+c");
  assert.equal(list(a, b, c), "abc", "undone");
  assert.equal(list(b, c), "a+bc");
  t.mock.timers.tick(SEEN / 2);
  assert.equal(list(c), "a+b+c", "two on their way at once");
  t.mock.timers.tick(SEEN / 2);
  assert.equal(list(c), "a-b+c", "each by itself");
  m.motion.folds.delete("l-a");
  assert.equal(list(c), "b+c", "the first gone, the second where it was");
  t.mock.timers.tick(SEEN);
  let rest = 300; on.held = () => rest;
  assert.equal(list(c), "b+c", "a pointer on its way somewhere finds nothing moving");
  rest = 0; t.mock.timers.tick(300);
  assert.equal(list(c), "b-c");
  m.motion.forget("l"); on.done = ({ key }) => key !== "b"; list(a, b, c);
  assert.equal(list(a, c), "ab-c", "one nobody dealt with has no check and doesn't wait");
  m.motion.forget("l"); list(b, c); m.motion.forget("l");
  assert.equal(list(b), "b", "gone while nobody was looking");
});

test("a draw Herdr cut off is drawn again a moment later, and one that finished isn't", () => {
  const motion = new Motion(), waits = [];
  let redrawn = 0;
  const cx = { notify() { redrawn++; }, timer: { after: (ms, fn) => waits.push([ms, fn]) } }, look = () => waits.shift()[1](cx);
  // A draw that's cut off never comes back, which a throw stands in for.
  const cut = () => { try { motion.drawing(cx, () => { throw new Error("interrupted"); }); } catch { /* Herdr shows its bar */ } };
  assert.equal(motion.drawing(cx, () => "page"), "page");
  look(); assert.equal(redrawn, 0);
  cut(); cut(); assert.equal(waits.length, 1, "one look, however many draws");
  look(); assert.equal(redrawn, 1);
  motion.drawing(cx, () => "page"); look(); assert.equal(redrawn, 1, "it made it, so nothing more");
  // One that goes on missing is tried less and less often, for as long as its bar would stay.
  const apart = [];
  for (cut(); apart.length < 10; cut()) { apart.push(waits[0][0]); look(); }
  assert.deepEqual(apart, [80, 160, 320, 640, 1280, 2560, 5120, 10_000, 10_000, 10_000]);
});

test("what slides under a pointer that holds still lights up once the page has stopped", () => {
  const m = moving(); let drawn = 0, scrolls = true;
  m.cx.notify = () => { drawn++; }; m.motion.scrolling = () => scrolls;
  for (const id of ["a", "b"]) { const on = find(lit(m.on(), id, div()), `${id}-lit`).handlers.on_hover; on(true, m.cx); if (id === "a") on(false, m.cx); }
  m.next(); assert.equal(drawn, 0, "none for each row that passes");
  scrolls = false;
  m.next(); assert.equal(drawn, 1);
  assert.equal(style(find(lit(m.on(), "b", div()), "b-lit"), "opacity"), 1);
});
