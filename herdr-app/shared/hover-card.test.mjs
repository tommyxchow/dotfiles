import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod, findAll, kids, screen, style, text } from "../test/fake-host.mjs";

const { HoverCards } = await loadMod("../shared/hover-card.js"), { tipOn } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js"), { div } = await import("gpui-kit");
const t = { border: "#333", popover: "#111", foreground: "#fff" };

// Three rows, with a pointer that moves between them and a clock.
function rows() {
  const cards = new HoverCards(), waits = [];
  let now = 0;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`), inside = (id) => findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0];
  const frame = screen(() => div().children(["a", "b", "c"].map(draw)), cx);
  return {
    cards, frame, later: (ms, fn) => waits.push({ at: now + ms, fn }),
    // Once the draws this asks for are through. A card that isn't up yet, or not any more, is there and not seen.
    up: () => { let shows = []; for (let i = 0; i < 4; i++) shows = frame(); return cards.warm && !shows.length ? text(inside(cards.on)) : shows.join(); },
    to: (id, from = null) => { draw(id).handlers.on_hover(true, cx); if (from) draw(from).handlers.on_hover(false, cx); }, off: (id) => draw(id).handlers.on_hover(false, cx),
    onto: (id) => inside(id).handlers.on_hover(true, cx),
    cx, move: (id, position, bounds, pressed_button) => draw(id).handlers.on_mouse_move({ position, bounds, pressed_button }, cx),
    pass: (ms) => { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; due.fn(cx); } now = until; },
  };
}

test("only the first card waits, and the next ones are up at once, one at a time, until the pointer has left the rows", () => {
  const r = rows();
  r.to("a"); r.pass(599); assert.equal(r.up(), "");
  r.pass(1); assert.equal(r.up(), "about a");
  r.to("b", "a"); assert.equal(r.up(), "about b");
  r.pass(1000); assert.equal(r.up(), "about b");
  r.off("b"); r.pass(299); assert.equal(r.up(), "about b"); r.pass(1); assert.equal(r.up(), "");
  r.to("c"); r.pass(599); assert.equal(r.up(), "");
});

test("from one row to the next there's a card in every draw, and only ever one", () => {
  const r = rows();
  r.to("a"); r.pass(1000); assert.equal(r.up(), "about a");
  const went = (id, from) => { r.to(id, from); return [r.frame(), r.frame(), r.frame(), r.frame()].map((shows) => shows.join(" and ")); };
  for (const [id, from] of [["b", "a"], ["c", "b"], ["b", "c"], ["a", "b"]]) {
    const draws = went(id, from), at = draws.indexOf(`about ${id}`);
    assert.ok(at > 0 && at < 3, `the next one is there within three draws: ${draws}`);
    assert.deepEqual(draws, draws.map((_shows, i) => `about ${i < at ? from : id}`), "and until then the last one");
  }
});

test("a pointer that runs down the list keeps the card it left until it has one to give for it", () => {
  const r = rows();
  r.to("a"); r.pass(1000); r.up();
  r.to("b", "a"); assert.deepEqual(r.frame(), ["about a"]); r.to("c", "b"); assert.deepEqual([r.frame(), r.frame()], [["about a"], ["about a"]]);
  assert.equal(r.up(), "about c");
  r.to("b", "c"); r.frame(); r.to("c", "b"); assert.deepEqual([r.frame(), r.frame(), r.frame()], [["about c"], ["about c"], ["about c"]], "back on it before it had gone");
});

test("a next card that never says how tall it is comes anyway", () => {
  const r = rows();
  r.to("a"); r.pass(1000); r.up(); r.to("b", "a"); r.pass(119); assert.deepEqual([r.cards.hand.last?.id, r.cards.on], ["a", "b"]);
  r.pass(1); assert.equal(r.cards.hand.last, null); assert.equal(r.up(), "about b");
});

test("the first card near the window's bottom waits for its own height before it comes, and so starts level with its row", (tt) => {
  const was = globalThis.window; globalThis.window = { mouse_position: () => ({ x: 5, y: 505 }), viewport_size: () => ({ width: 1000, height: 800 }) }; tt.after(() => { globalThis.window = was; });
  const r = rows(), cx = { notify() {}, timer: { after: (ms, fn) => r.later(ms, fn) } }, draw = () => r.cards.card("d", t, "row", () => "about d", { beside: true }), frame = screen(draw, cx);
  const row = draw(); row.handlers.on_mouse_move({ position: { x: 5, y: 505 }, bounds: { x: 0, y: 500, width: 200, height: 28 } }, cx); row.handlers.on_hover(true, cx);
  r.pass(600); frame(); r.pass(40); assert.equal(r.cards.up, false, "it can't tell yet, and a guess would put it too high");
  frame(); frame(); r.pass(40); assert.equal(r.cards.up, true); assert.deepEqual(frame(), ["about d"]);
  assert.equal(style(findAll(draw(), (n) => n.kind === "popup")[0], "anchor"), "top_left");
});

test("passing over rows without resting on one opens nothing", () => {
  const r = rows();
  r.to("a"); r.pass(400); r.to("b", "a"); r.pass(400);
  assert.equal(r.up(), "", "the wait starts over on each");
  r.off("b"); r.pass(1000);
  assert.equal(r.up(), "");
});

test("a card can wait until the pointer has all but stopped, however long a slow hand is on its row", (tt) => {
  const r = rows(), at = { x: 0, y: 10 }, was = globalThis.window; globalThis.window = { mouse_position: () => ({ ...at }), viewport_size: () => ({ width: 900, height: 900 }) }; tt.after(() => { globalThis.window = was; });
  r.cards.still = true; r.to("a");
  for (let i = 0; i < 40; i++) { at.x += 4; r.pass(50); }
  assert.equal(r.up(), "", "two seconds on it, and never still");
  at.x += 2; r.pass(200); assert.equal(r.up(), "about a", "a hand that rests still shakes a little");
});

test("a press opens a card at once, and takes down another's", () => {
  const r = rows(), cx = { notify() {}, timer: { after: (ms, fn) => r.later(ms, fn) } };
  r.to("a"); r.pass(100); r.cards.now("a", cx); assert.equal(r.up(), "about a");
  r.cards.now("b", cx); assert.equal(r.up(), "about b"); r.pass(1000); assert.equal(r.up(), "about b", "with no rest left over from before");
});

test("whether the pointer is on a row goes by where it is, though Herdr said it left", (tt) => {
  const r = rows(), at = { x: 20, y: 10 }, was = globalThis.window; globalThis.window = { mouse_position: () => at, viewport_size: () => ({ width: 900, height: 900 }) }; tt.after(() => { globalThis.window = was; });
  r.cards.near = { id: "a", box: { x: 0, y: 0, width: 40, height: 20 } }; r.cards.on = "a";
  assert.equal(r.cards.onRow("a"), true); at.y = 30; assert.equal(r.cards.onRow("a"), false); at.y = 10; assert.equal(r.cards.onRow("b"), false);
});

// Herdr says once that the pointer is on a row, and then nothing more about it (hover-card.js, `lost`).
function silent(tt) {
  const r = rows(), card = { x: 60, y: 0, width: 100, height: 400 }, boxes = { a: { x: 0, y: 0, width: 40, height: 20 }, b: { x: 0, y: 20, width: 40, height: 20 } }, was = globalThis.window;
  tt.after(() => { globalThis.window = was; });
  const to = (x, y, pressed_button) => {
    const position = { x, y }; globalThis.window = { ...was, mouse_position: () => position };
    if (r.cards.on && r.cards.warm) r.cards.moved(r.cards.on, { position, bounds: card, pressed_button }, r.cx);
    for (const [id, box] of Object.entries(boxes)) if (x <= 40 && y >= box.y && y < box.y + box.height) r.move(id, position, box, pressed_button);
  };
  return { ...r, at: to, start: (id, y) => { r.to(id); to(20, y); r.pass(600); assert.equal(r.up(), `about ${id}`); } };
}

test("a card goes once the pointer is off it and its row, though Herdr never said it left, and comes again when it's back", (tt) => {
  const r = silent(tt);
  r.start("a", 10);
  r.at(20, 12); r.pass(1000); assert.equal(r.up(), "about a", "still on the row");
  r.at(20, 500); r.at(20, 600); r.pass(1000); assert.equal(r.up(), "", "off both");
  r.at(20, 10); r.pass(600); assert.equal(r.up(), "about a", "back, which Herdr doesn't say either");
  r.off("a"); r.pass(1000); assert.equal(r.up(), "", "and when it does say so");
});

for (const ends of ["hide", "finish"]) {
  test(`a row Herdr went silent about opens again after its card is taken down from inside (${ends})`, (tt) => {
    const r = silent(tt);
    r.start("a", 10); r.at(80, 10); r.onto("a"); r.cards[ends](r.cx); r.pass(1000); assert.equal(r.up(), "");
    r.at(20, 500); r.at(20, 10); r.pass(600); assert.equal(r.up(), "about a");
  });
}

test("a click on the row takes its card down until the pointer has left", (tt) => {
  const r = silent(tt);
  r.start("a", 10); r.cards.hide(r.cx); r.at(20, 11); r.pass(1000); assert.equal(r.up(), "");
});

test("each row Herdr went silent about is remembered, and a drag or a quick pass over one opens nothing", (tt) => {
  const r = silent(tt);
  r.start("a", 10); r.at(20, 500); r.pass(1000); r.start("b", 30); r.at(20, 500); r.pass(1000);
  r.at(20, 10); r.pass(600); assert.equal(r.up(), "about a", "the first of the two");
  r.at(20, 500); r.pass(1000); r.at(20, 10, "left"); r.pass(1000); assert.equal(r.up(), "", "dragging");
  r.at(20, 10); r.pass(50); r.at(20, 500); r.pass(1000); assert.equal(r.up(), "", "gone again before it opened");
  r.at(20, 10); r.pass(600); assert.equal(r.up(), "about a", "and a rest still opens it");
});

test("a pointer on its way to the card finds it as it was, and is still on it there", () => {
  const r = rows();
  r.to("a"); r.pass(600); r.off("a");
  r.pass(100); assert.equal(r.up(), "about a"); r.onto("a"); r.pass(1000);
  assert.equal(r.up(), "about a");
});

test("one quick move onto the card, heard before the pointer has left the row, is still on it", () => {
  const r = rows();
  r.to("a"); r.pass(600); r.onto("a"); r.off("a"); r.pass(1000);
  assert.equal(r.up(), "about a");
});

test("a card with something unfinished in it outlasts the pointer, and gives way only to a row it rests on", () => {
  const r = rows(); let why = true; r.cards.keeps = () => why;
  r.to("a"); r.pass(600); r.onto("a"); r.off("a");
  const leave = () => r.cards.leave("a", "card", { timer: { after: (ms, fn) => r.later(ms, fn) }, notify() {} });
  leave(); r.pass(2000); assert.equal(r.up(), "about a");
  r.to("b"); r.pass(400); r.off("b"); r.to("c"); r.pass(400); r.off("c"); r.pass(1000); assert.equal(r.up(), "about a", "passed over");
  why = "keys"; r.to("b"); r.pass(2000); assert.equal(r.up(), "about a", "never from under the keyboard"); r.off("b"); why = true;
  r.to("b"); r.pass(600); assert.equal(r.up(), "about b");
});

test("a card that's done with goes though the pointer is on it, and is there again for the next rest", () => {
  const r = rows();
  r.to("a"); r.pass(600); r.onto("a"); r.off("a");
  r.cards.finish({ notify() {}, timer: { after: (ms, fn) => r.later(ms, fn) } }); r.pass(200);
  assert.equal(r.up(), "");
  r.to("a"); r.pass(600); assert.equal(r.up(), "about a");
});

test("a page that goes away under the pointer starts over when it's back", () => {
  const r = rows();
  r.to("a"); r.pass(600); r.cards.reset(); assert.equal(r.up(), "");
  r.to("a"); r.pass(599); assert.equal(r.up(), "");
});

test("a card opens over its row with its gap around it, or under one whose own picture is above", () => {
  const cards = new HoverCards(); cards.on = "a"; cards.warm = true;
  const popup = (more) => findAll(cards.card("a", t, "row", "words", more), (n) => n.kind === "popup")[0], held = (more) => { const el = popup(more), inside = findAll(el, (n) => n.elementId === "a-inside")[0]; return [style(el, "anchor"), style(kids(el)[1], "pb"), style(inside, "mt")]; };
  assert.deepEqual([held(), held({ below: true })], [["bottom_left", 4, undefined], ["top_left", undefined, 4]], "a margin under it would be lost");
});

test("a card beside its row starts level with it, and is up from the pointer's rest until it has left both", () => {
  const cards = new HoverCards(), waits = [];
  let now = 0;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } }, pass = (ms) => { now += ms; for (const due of waits.filter((w) => w.at <= now)) { waits.splice(waits.indexOf(due), 1); due.fn(cx); } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`, { beside: true }), popup = (id) => findAll(draw(id), (n) => n.kind === "popup")[0], says = (id) => { const inside = findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0]; return inside ? text(inside) : null; };
  const set = (name) => popup("a").calls.find(([call]) => call === name)?.[1][0];
  draw("a").handlers.on_hover(true, cx); pass(599); assert.equal(popup("a"), undefined, "a closed one costs a frame wherever a mark turns");
  pass(1); assert.equal(says("a"), "about a");
  assert.deepEqual([set("anchor"), set("top"), set("right")], ["top_left", 0, 0]);
  draw("b").handlers.on_hover(true, cx); draw("a").handlers.on_hover(false, cx);
  cards.hand.now(cx); assert.deepEqual([says("a"), says("b")], [null, "about b"], "the next row's as soon as it's laid out, and never two");
  const inside = findAll(draw("b"), (n) => n.elementId === "b-inside")[0];
  draw("b").handlers.on_hover(false, cx); pass(200); inside.handlers.on_hover(true, cx); pass(1000);
  assert.equal(says("b"), "about b", "on the card");
  inside.handlers.on_hover(false, cx); pass(300); assert.equal(says("b"), null);
});

test("a card near an edge opens on the side with room, lined up with its row, and slides out of the row there", () => {
  globalThis.window = { viewport_size: () => ({ width: 1000, height: 800 }) };
  try {
    const opened = (box, more) => {
      const cards = new HoverCards(), cx = { notify() {}, timer: { after() {} } }; cards.on = "a"; cards.warm = true;
      const draw = () => cards.card("a", t, "row", "words", more), all = (test) => findAll(draw(), test)[0];
      findAll(draw(), (n) => n.elementId === "row-a")[0].handlers.on_mouse_move({ position: { x: box.x + 5, y: box.y + 5 }, bounds: box }, cx); cards.place.clear();
      draw(); findAll(draw(), (n) => Boolean(n.handlers?.on_size_change))[0]?.handlers.on_size_change({ width: 339, height: 198 }, cx);
      const el = all((n) => n.elementId === "a-inside");
      return [style(all((n) => n.kind === "popup"), "anchor"), style(el, "top") ?? style(el, "left")];
    };
    const row = (x, y) => ({ x, y, width: 200, height: 28 });
    assert.deepEqual([opened(row(30, 500)), opened(row(30, 60))], [["bottom_left", 6], ["top_left", -6]]);
    assert.deepEqual([opened(row(30, 100), { below: true }), opened(row(30, 700), { below: true })], [["top_left", -6], ["bottom_left", 6]]);
    assert.deepEqual([opened(row(30, 100), { beside: true }), opened(row(30, 740), { beside: true }), opened(row(780, 100), { beside: true })], [["top_left", -6], ["bottom_left", -6], ["top_right", 6]]);
    assert.deepEqual(opened(row(780, 500)), ["bottom_right", 6]);
  } finally { delete globalThis.window; }
});

test("a card with too much to say stops at its height and scrolls, from the top each time", () => {
  const cards = new HoverCards(), cx = { notify() {}, timer: { after() {} } }, says = () => findAll(cards.card("a", t, "row", "words", { beside: true }), (n) => n.elementId === "a-says")[0];
  cards.on = "a"; cards.warm = true;
  assert.equal(style(says(), "max_h"), 478, "all of it but the card's line, so a cut row is cut there");
  assert.equal(style(kids(says())[0], "flex_none"), true, "squeezed to the card, there would be nothing to scroll");
  assert.deepEqual([style(says(), "py"), style(kids(says())[0], "pt"), style(kids(says())[0], "pb")], [undefined, 12, 12], "padding on what scrolls, or the card ends in empty space");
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
  const inside = () => findAll(draw(), (n) => /-inside$/.test(n.elementId ?? ""))[0];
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

// A list of 28px rows with a card beside each, and a pointer Herdr tells of as it does: the card that's up hears each move
// first, then what it came onto, then what it left. Says which row's card is up, and how long the last one waited for it.
function list({ top = 945, left = 8, right = 422, tall = 300, width = 360, beside = true } = {}) {
  const cards = new HoverCards(), waits = [], real = Date.now, first = 10; // The row that starts at `top`.
  let now = 5000, over = null;
  Date.now = () => now;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } }, idOf = (row) => `r${row}`, topOf = (id) => top + (Number(id.slice(1)) - first) * 28;
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`, { beside }), inside = (id) => findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0];
  const up = () => (cards.on && inside(cards.on) ? cards.on : null), box = (id) => (beside ? { x: 434, y: topOf(id), width, height: tall } : { x: left, y: topOf(id) - tall, width, height: tall });
  const heard = (id) => findAll(draw(id), (n) => n.handlers?.on_window_mouse_move)[0];
  const holds = (b, x, y) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  const tell = (part, on) => (part.card ? inside(part.id)?.handlers.on_hover(on, cx) : draw(part.id).handlers.on_hover(on, cx));
  return {
    cards, up, end: () => { Date.now = real; }, timers: () => waits.length,
    pass(ms) { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; due.fn(cx); } now = until; },
    move(x, y) {
      const id = up();
      globalThis.window = { ...globalThis.window, mouse_position: () => ({ x, y }) };
      if (id) heard(id).handlers.on_window_mouse_move({ position: { x, y }, bounds: box(id) }, cx);
      const next = up() && holds(box(up()), x, y) ? { id: up(), card: true } : x >= left && x <= right ? { id: idOf(first + Math.floor((y - top) / 28)), card: false } : null;
      if (next?.id === over?.id && next?.card === over?.card) return;
      const was = over; over = next;
      if (next) tell(next, true);
      if (was) tell(was, false);
    },
    on: () => over,
  };
}
const PATHS = JSON.parse(readFileSync(new URL("../test/pointer-paths.json", import.meta.url), "utf8"));
for (const [name, { want, path }] of Object.entries(PATHS)) test(`a pointer's path as Herdr reported it, over a dense list: ${name}`, () => {
  const r = list({ tall: name === "up the list" ? 500 : 300 }), window = globalThis.window;
  try {
    r.move(path[0][1], path[0][2]); r.pass(700);
    const first = r.up();
    assert.ok(first, "the first row's card is up");
    let last = 0, late = 0;
    for (const [ms, x, y] of path) {
      r.pass(ms - last); last = ms; r.move(x, y);
      if (/straight|drift|up the/.test(name) && r.on() && r.up() !== r.on().id) late++;
    }
    if (want === "card") { r.pass(1000); assert.deepEqual([r.up(), r.on()], [first, { id: first, card: true }], "and still is, with the pointer on it"); }
    else { assert.equal(late, 0, "each row's card is up the moment the pointer is on the row"); r.pass(400); assert.equal(r.up(), r.on().id, "the row it ends on has its card"); assert.notEqual(r.up(), first); }
  } finally { r.end(); globalThis.window = window; }
});

test("a pointer on its way to the card keeps it however slow it is, and none of its moves leaves a timer each", () => {
  const r = list(), window = globalThis.window;
  try {
    r.move(300, 960); r.pass(700);
    const first = r.up();
    for (let i = 1; i < 110; i++) { r.pass(20); r.move(300 + i, 960 + Math.round(i * 0.7)); assert.equal(r.up(), first, `${i}px along`); }
    assert.ok(r.timers() < 30, `${r.timers()} timers`);
    assert.notEqual(r.on().id, first, "over another row");
    r.pass(400); assert.equal(r.up(), r.on().id, "until it stops there");
  } finally { r.end(); globalThis.window = window; }
});

test("a card over its row is reached on a slant from the row's far end, and moving along the list swaps it at once", () => {
  for (const [name, to, want] of [["a slant", [330, 920], "card"], ["straight up, past the card's end", [642, 870], "swap"], ["down", [650, 1040], "swap"]]) {
    const r = list({ right: 800, width: 339, tall: 100, beside: false }), window = globalThis.window, from = [640, 965];
    try {
      r.move(...from); r.pass(700);
      const first = r.up(), steps = 24;
      for (let i = 1; i <= steps; i++) { r.pass(16); r.move(...from.map((v, at) => Math.round(v + (to[at] - v) * i / steps))); if (want === "swap") assert.equal(r.up(), r.on().id, name); }
      if (want === "card") { r.pass(1000); assert.deepEqual([r.up(), r.on()], [first, { id: first, card: true }], name); } else assert.notEqual(r.up(), first, name);
    } finally { r.end(); globalThis.window = window; }
  }
});

test("a list scrolled under a still pointer shows the card of the row that comes under it", () => {
  const r = list(), window = globalThis.window;
  try {
    r.move(200, 960); r.pass(700);
    for (let i = 1; i < 5; i++) { r.pass(16); r.move(200 + 6 * i, 960); }
    r.pass(300);
    r.cards.enter("r11", "row", { notify() {}, timer: { after() {} } });
    assert.equal(r.up(), "r11");
  } finally { r.end(); globalThis.window = window; }
});

test("a control in the row, or another list's row, that the pointer only crosses on its way takes nothing from the card", () => {
  const r = list(), window = globalThis.window, other = new HoverCards();
  try {
    r.cards.tips = other.tips = { over: new Map(), cards: new Set([r.cards, other]) };
    r.move(200, 951); r.pass(700);
    const first = r.up(), waits = [], cx = { notify() {}, timer: { after: (ms, fn) => waits.push([ms, fn]) } };
    r.cards.tips.over.set("copy", {}); r.cards.turned({ notify() {}, timer: { after: (ms, fn) => waits.push([ms, fn]) } });
    for (let i = 1; i < 12; i++) { r.pass(12); r.move(200 + 4 * i, 951 + i); }
    for (const [ms, fn] of waits.splice(0)) if (ms === 120) fn(cx);
    assert.deepEqual([r.up(), r.cards.up], [first, true], "slowly over a button");
    r.cards.tips.over.clear(); waits.length = 0;
    other.enter("theirs", "row", cx);
    for (const [ms, fn] of waits.splice(0)) if (ms === 600) fn(cx);
    assert.equal(other.warm, false, "over a row of the list under it");
  } finally { r.end(); globalThis.window = window; }
});

test("a row stays lit while its card is up, so it's clear whose card that is", () => {
  const motion = new Motion(), lit = () => style(motion.on(t, null).motion.layer("a", { color: "#222" }), "opacity"), cards = new HoverCards();
  cards.card("a", motion.on(t, null), "row", "about a");
  assert.equal(lit(), 0);
  Object.assign(cards, { on: "a", warm: true, up: true }); assert.equal(lit(), 1, "with the pointer on another row, or on the card");
  cards.up = false; assert.equal(lit(), 0);
  cards.up = true; cards.card("a", motion.on(t, null), "row", "about a", { lights: "row-a" });
  assert.deepEqual([lit(), style(motion.on(t, null).motion.layer("row-a", { color: "#222" }), "opacity")], [0, 1], "one whose highlight has a name of its own");
});

test("selecting words in a card, the pointer can run off it and over other rows, and it goes once the button is up", () => {
  const cards = new HoverCards(), waits = []; let now = 0;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } }, pass = (ms) => { now += ms; for (const due of waits.filter((w) => w.at <= now)) { waits.splice(waits.indexOf(due), 1); due.fn(cx); } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`), inside = (id) => findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0], box = { x: 0, y: 0, width: 300, height: 200 };
  const to = (x, pressed_button) => cards.moved("a", { position: { x, y: 100 }, bounds: box, pressed_button }, cx);
  draw("a").handlers.on_hover(true, cx); pass(600); inside("a").handlers.on_hover(true, cx); draw("a").handlers.on_hover(false, cx);
  inside("a").handlers["on_mouse_down left"]?.({}, cx); to(200, "left"); to(400, "left");
  inside("a").handlers.on_hover(false, cx); draw("b").handlers.on_hover(true, cx); pass(2000);
  assert.ok(inside("a") && !inside("b"), "still up");
  draw("b").handlers.on_hover(false, cx); to(420); pass(400);
  assert.equal(inside("a"), undefined);
  assert.equal(inside("b"), undefined);
});

test("a button in a card that takes it down leaves the next row's card free to open", () => {
  const cards = new HoverCards(), waits = []; let now = 0;
  const cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } }, pass = (ms) => { now += ms; for (const due of waits.filter((w) => w.at <= now)) { waits.splice(waits.indexOf(due), 1); due.fn(cx); } };
  const draw = (id) => cards.card(id, t, "row", () => `about ${id}`), inside = (id) => findAll(draw(id), (n) => n.elementId === `${id}-inside`)[0];
  draw("a").handlers.on_hover(true, cx); pass(600); inside("a").handlers.on_hover(true, cx); draw("a").handlers.on_hover(false, cx);
  inside("a").handlers["on_mouse_down left"]?.({}, cx); cards.hide(cx); pass(400);
  draw("b").handlers.on_hover(true, cx); pass(600);
  assert.ok(inside("b"));
});

// Two rows whose own button has a tooltip, with a press in the first one's card.
async function pressedCard() {
  const cards = new HoverCards(), motion = new Motion(), waits = [], gone = new Set(), box = { x: 0, y: 0, width: 300, height: 200 }; let now = 0;
  const cx = { notify() {}, spawn() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  const pass = (ms) => { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; due.fn(cx); } now = until; };
  const get = (id) => findAll(motion.drawing(cx, () => { const drawn = motion.on(t, cx); return div().children(["a", "b"].filter((one) => !gone.has(one)).map((one) => cards.card(one, drawn, div().id(`btn-${one}`).map(tipOn(drawn, `btn-${one}`, "Close")), () => `about ${one}`))); }), (n) => n.elementId === id)[0];
  const row = (id) => get(`row-${id}`).handlers, inside = (id) => get(`${id}-inside`), to = (x, y, pressed_button) => inside("a") && cards.moved("a", { position: { x, y }, bounds: box, pressed_button }, cx);
  row("a").on_hover(true, cx); pass(700); inside("a").handlers.on_hover(true, cx); row("a").on_hover(false, cx); inside("a").handlers["on_mouse_down left"]?.({}, cx);
  return { cx, pass, row, inside, to, gone, tips: () => motion.tips };
}

test("selecting words, a stop on a button of the card's own row keeps the card, and the next row's opens once let go", async () => {
  const { cx, pass, row, inside, to, tips } = await pressedCard();
  to(100, 100, "left"); to(100, 215, "left"); inside("a").handlers.on_hover(false, cx); row("a").on_hover(true, cx);
  tips().move("btn-a", { position: { x: 100, y: 215 }, bounds: { x: 90, y: 205, width: 28, height: 28 } }, cx); pass(2000);
  assert.ok(inside("a"), "still up");
  to(200, 260); tips().leave("btn-a", cx); row("a").on_hover(false, cx); pass(1000);
  row("b").on_hover(true, cx); pass(1000);
  assert.ok(inside("b"));
});

test("a press in a card whose row then goes away leaves the next row's card free to open", async () => {
  const { cx, pass, row, inside, gone } = await pressedCard();
  gone.add("a"); pass(1000);
  row("b").on_hover(true, cx); row("b").on_mouse_move({ bounds: { x: 0, y: 40, width: 300, height: 30 } }, cx); pass(1000);
  assert.ok(inside("b"));
});
