import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, findAll, kids, style, text } from "../test/fake-host.mjs";

const { HoverCards } = await loadMod("../shared/hover-card.js"), { tipOn } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js"), { div } = await import("gpui-kit");
const t = { border: "#333", popover: "#111", foreground: "#fff" };

// Three rows, with a pointer that moves between them and a clock.
function rows() {
  const cards = new HoverCards(), waits = [], drawn = { count: 0 };
  let now = 0;
  const cx = { notify() { drawn.count++; }, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`), kit = (id) => findAll(draw(id), (n) => n.kind === "hover_card")[0];
  const set = (id, name) => kit(id).calls.find(([call]) => call === name)[1][0];
  return {
    cards, drawn, name: (id) => kit(id).elementId, says: (id) => text(kit(id).card), wait: (id) => set(id, "open_delay"),
    edged: (id) => kit(id).card.calls.some(([call]) => call === "border_1"),
    to: (id, from = null) => { draw(id).handlers.on_hover(true, cx); if (from) draw(from).handlers.on_hover(false, cx); }, off: (id) => draw(id).handlers.on_hover(false, cx),
    onto: (id) => kit(id).card.handlers.on_hover(true, cx),
    pass: (ms) => { now += ms; for (const due of waits.filter((w) => w.at <= now)) { waits.splice(waits.indexOf(due), 1); due.fn(cx); } },
  };
}

test("moving to the next row takes the last card down at once and never leaves it empty", () => {
  const r = rows(), was = r.name("a");
  assert.equal(r.says("a"), ""); assert.ok(!r.edged("a"), "a card with nothing to say has no box to see");
  r.to("a"); r.pass(600);
  assert.equal(r.says("a"), "about a"); assert.equal(r.name("a"), was, "resting on it doesn't start it over");
  r.to("b", "a");
  assert.notEqual(r.name("a"), was, "a new name, so the kit has no open card for it");
  assert.equal(r.says("b"), "about b"); assert.ok(!r.edged("a"));
});

test("only the first card waits, and the next ones open at once until the pointer has left the rows", () => {
  const r = rows();
  r.to("a"); r.pass(599);
  assert.equal(r.wait("b"), 600, "none has opened yet");
  r.pass(1);
  assert.equal(r.wait("b"), 0);
  r.to("b", "a"); r.pass(1000);
  assert.equal(r.wait("c"), 0);
  r.off("b"); r.pass(299); assert.equal(r.wait("c"), 0); r.pass(1);
  assert.equal(r.wait("c"), 600);
});

test("passing over rows without resting on one opens nothing", () => {
  const r = rows();
  r.to("a"); r.pass(400); r.to("b", "a"); r.pass(400);
  assert.equal(r.wait("c"), 600, "the wait starts over on each");
  r.off("b"); r.pass(1000);
  assert.equal(r.wait("c"), 600);
});

test("a pointer on its way to the card finds it as it was, and is still on it there", () => {
  const r = rows(), was = r.name("a");
  r.to("a"); r.pass(600); r.off("a");
  assert.equal(r.says("a"), "about a");
  r.pass(100); r.onto("a"); r.pass(1000);
  assert.equal(r.name("a"), was); assert.equal(r.wait("b"), 0);
});

test("one quick move onto the card, heard before the pointer has left the row, is still on it", () => {
  const r = rows();
  r.to("a"); r.pass(600); r.onto("a"); r.off("a"); r.pass(1000);
  assert.equal(r.wait("b"), 0);
});

test("a page that goes away under the pointer starts over when it's back", () => {
  const r = rows();
  r.to("a"); r.pass(600); r.cards.reset();
  assert.equal(r.wait("a"), 600); assert.equal(r.says("a"), "");
});

test("a card opens over its row, or under one whose own picture is above", () => {
  const cards = new HoverCards(), anchor = (more) => findAll(cards.card("a", t, "row", "words", more), (n) => n.kind === "hover_card")[0].calls.find(([call]) => call === "anchor")[1][0];
  assert.deepEqual([anchor(), anchor({ below: true })], ["bottom_left", "top_left"]);
});

test("a card beside its row starts level with it, and is up from the pointer's rest until it has left both", () => {
  const cards = new HoverCards(), waits = [];
  let now = 0;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } }, pass = (ms) => { now += ms; for (const due of waits.filter((w) => w.at <= now)) { waits.splice(waits.indexOf(due), 1); due.fn(cx); } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`, { beside: true }), popup = (id) => findAll(draw(id), (n) => n.kind === "popup")[0], says = (id) => { const inside = findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0]; return inside ? text(inside) : null; };
  const set = (name) => popup("a").calls.find(([call]) => call === name)?.[1][0];
  assert.deepEqual([set("anchor"), set("top"), set("right")], ["top_left", 0, 0]);
  draw("a").handlers.on_hover(true, cx); pass(599); assert.equal(says("a"), null);
  pass(1); assert.equal(says("a"), "about a");
  draw("b").handlers.on_hover(true, cx); draw("a").handlers.on_hover(false, cx);
  assert.deepEqual([says("a"), says("b")], [null, "about b"], "the next row's at once, and never two");
  const inside = findAll(draw("b"), (n) => n.elementId === "b-inside")[0];
  draw("b").handlers.on_hover(false, cx); pass(200); inside.handlers.on_hover(true, cx); pass(1000);
  assert.equal(says("b"), "about b", "on the card");
  inside.handlers.on_hover(false, cx); pass(300); assert.equal(says("b"), null);
});

test("a card with too much to say stops at its height and scrolls, from the top each time", () => {
  const cards = new HoverCards(), cx = { notify() {}, timer: { after() {} } }, says = () => findAll(cards.card("a", t, "row", "words", { beside: true }), (n) => n.elementId === "a-says")[0];
  cards.on = "a"; cards.warm = true;
  assert.equal(style(says(), "max_h"), 470);
  assert.equal(style(kids(says())[0], "flex_none"), true, "squeezed to the card, there would be nothing to scroll");
  assert.deepEqual([style(says(), "py"), style(kids(says())[0], "py")], [undefined, 8], "padding on what scrolls, or the card ends in empty space");
  const first = cards.scroll;
  cards.enter("b", "row", cx);
  assert.notEqual(cards.scroll, first);
  const second = cards.scroll;
  cards.leave("b", "row", cx); cards.enter("b", "card", cx);
  assert.equal(cards.scroll, second, "from its row into the card, it stays where it is");
  cards.leave("b", "card", cx); cards.warm = false; cards.enter("b", "row", cx);
  assert.notEqual(cards.scroll, second, "closed and opened again, it's back at its top");
});

// Two rows 60 tall, each with a dot that has a tooltip, and a pointer Herdr tells of as it does: what it came onto hears it
// first, or, with `dotFirst`, the dot before its row.
function dotted({ beside = false, dotFirst = false } = {}) {
  const motion = new Motion(), cards = new HoverCards(), waits = [], ids = ["a", "b"];
  let now = 0, row = null, dot = null, onCard = null, stale = false;
  const cx = { notify() { stale = true; }, spawn() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } }, box = (id) => ({ x: 0, y: 60 * ids.indexOf(id) + 20, width: 24, height: 24 });
  const draw = (cut = false) => motion.drawing(cx, () => { stale = false; const t = motion.on(t0, cx); motion.tipsWithin = 1000; if (cut) throw new Error("cut off"); return div().children(ids.map((id) => cards.card(id, t, div().id(`line-${id}`).children(r.dots.includes(id) ? [div().id(`dot-${id}`).map(tipOn(t, `dot-${id}`, `mark ${id}`))] : []), () => `about ${id}`, { beside }))); });
  const at = (id) => findAll(draw(), (n) => n.elementId === `row-${id}`)[0], tip = (id) => findAll(draw(), (n) => n.elementId === `dot-${id}`)[0].tipLayer;
  const inside = () => findAll(draw(), (n) => n.kind === "hover_card").map((n) => n.card).concat(beside ? [draw()] : []).flatMap((n) => findAll(n, (e) => /-inside$/.test(e.elementId ?? "")))[0];
  const r = {
    cards, dots: [...ids], draw, cutOff: () => assert.throws(() => draw(true), /cut off/),
    // To row `id`, on its dot or beside it, or off them all.
    to(id, onDot = false) {
      const next = onDot ? id : null, wasRow = row, wasDot = dot;
      const rows = () => { if (id && id !== wasRow) at(id).handlers.on_hover(true, cx); }, dots = () => { if (next) tip(next).handlers.on_mouse_move({ position: { x: 5, y: box(next).y + 5 }, bounds: box(next) }, cx); };
      for (const says of dotFirst ? [dots, rows] : [rows, dots]) says();
      if (wasRow && wasRow !== id) at(wasRow).handlers.on_hover(false, cx);
      if (wasDot && wasDot !== next) tip(wasDot).handlers.on_hover(false, cx);
      if (onCard) { onCard.handlers.on_hover(false, cx); onCard = null; }
      row = id; dot = next;
    },
    toCard() { const card = inside(), was = [row, dot]; if (was[0]) at(was[0]).handlers.on_hover(false, cx); if (was[1]) tip(was[1]).handlers.on_hover(false, cx); card.handlers.on_hover(true, cx); onCard = card; row = dot = null; },
    pass(ms) { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; due.fn(cx); if (stale) draw(); } now = until; },
    card: () => { const up = inside(); return up && cards.warm ? text(up) : ""; },
    tip: () => findAll(draw(), (n) => Boolean(n.tipLayer)).flatMap((n) => findAll(n.tipLayer, (e) => e.kind === "popup")).map((n) => text(n)).join(),
  };
  return r;
}
const t0 = { ...t };

for (const beside of [false, true]) for (const dotFirst of [false, true]) test(`a control in a row shows only its own words, ${beside ? "beside" : "over"} the row, ${dotFirst ? "heard first" : "heard after the row"}`, () => {
  const r = dotted({ beside, dotFirst });
  r.to("a", true); r.pass(2000);
  assert.deepEqual([r.card(), r.tip()], ["", "mark a"], "straight onto it");
  r.to("a"); r.pass(599); assert.equal(r.card(), "", "the row's own rest starts over");
  r.pass(1); assert.deepEqual([r.card(), r.tip()], ["about a", ""]);
  r.to("a", true); r.pass(119); assert.equal(r.card(), "about a", "one passing over it keeps the card");
  r.pass(200); assert.deepEqual([r.card(), r.tip()], ["", "mark a"], "and one resting there gets its words soon after");
  r.to("b", true); r.pass(1000); assert.deepEqual([r.card(), r.tip()], ["", "mark b"], "from dot to dot no card opens");
  r.to("b"); r.pass(600); assert.deepEqual([r.card(), r.tip()], ["about b", ""]);
});

test("a pointer that crosses a control on its way to the card keeps the card", () => {
  const r = dotted();
  r.to("a"); r.pass(700); r.to("a", true); r.pass(60); r.toCard(); r.pass(2000);
  assert.equal(r.card(), "about a");
});

test("a card caught on its way out comes back at once", () => {
  const r = dotted();
  r.to("a"); r.pass(700); r.to("a", true); r.pass(150); assert.equal(r.cards.up, false);
  r.to("a"); assert.equal(r.cards.up, true); r.pass(1000); assert.equal(r.card(), "about a");
});

test("a control that goes from under a still pointer gives the row its card back", () => {
  const r = dotted();
  r.to("a", true); r.pass(700); assert.equal(r.tip(), "mark a");
  r.dots = ["b"]; r.draw(); r.pass(601); // One draw, since there may be no other.
  assert.deepEqual([r.card(), r.tip()], ["about a", ""]);
});

test("a draw that's cut off doesn't lose what the pointer is on", () => {
  const r = dotted();
  r.to("a", true); r.pass(700); r.cutOff(); r.pass(2000);
  assert.deepEqual([r.card(), r.tip()], ["", "mark a"]);
});

test("a picture over a card's words is outside what scrolls, and takes its height from a short window's", () => {
  const cards = new HoverCards(), says = (head) => findAll(cards.card("a", t, "row", "words", { beside: true, head }), (n) => n.elementId === "a-says")[0], before = globalThis.window;
  cards.on = "a"; cards.warm = true;
  const card = cards.card("a", t, "row", "words", { beside: true, head: { high: 300, el: div().id("top") } });
  assert.equal(findAll(card, (n) => n.elementId === "top").length, 1);
  assert.equal(findAll(says({ high: 300, el: div().id("top") }), (n) => n.elementId === "top").length, 0);
  try {
    globalThis.window = { ...before, viewport_size: () => ({ height: 700 }) };
    assert.equal(style(says(null), "max_h") - style(says({ high: 300, el: div() }), "max_h"), 480 - (700 - 32 - 300));
  } finally { globalThis.window = before; }
});
