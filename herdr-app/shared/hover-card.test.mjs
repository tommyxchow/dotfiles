import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, findAll, text } from "../test/fake-host.mjs";

const { HoverCards, Tips } = await loadMod("../shared/hover-card.js");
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

test("a card opens over its row, beside it, or under one whose own picture is above", () => {
  const cards = new HoverCards(), anchor = (more) => findAll(cards.card("a", t, "row", "words", more), (n) => n.kind === "hover_card")[0].calls.find(([call]) => call === "anchor")[1][0];
  assert.deepEqual([anchor(), anchor({ beside: true }), anchor({ below: true })], ["bottom_left", "left_center", "top_left"]);
});

// One control under a pointer, its tooltip's label read as it's on screen.
function control() {
  const tips = new Tips(), waits = [], cx = { notify() {}, timer: { after: (ms, fn) => waits.push(fn) } };
  const draw = (label = "New tab") => tips.tip("new", t, "button", label), kit = (label) => findAll(draw(label), (n) => n.kind === "hover_card")[0];
  return { tips, cx, says: (label) => text(kit(label).card), name: () => kit().elementId, rest: () => { draw().handlers.on_hover(true, cx); for (const due of waits.splice(0)) due(cx); } };
}

test("a pressed control's tooltip goes, and the control keeps its name, or Herdr would have no click for the press", () => {
  const c = control(), name = c.name();
  c.rest();
  assert.equal(c.says(), "New tab");
  c.tips.hide(c.cx);
  assert.equal(c.says(), ""); assert.equal(c.name(), name);
});

test("a tooltip follows its label while it's up, and a control with none opens nothing", () => {
  const c = control();
  c.rest();
  assert.equal(c.says("Close tab"), "Close tab"); assert.equal(c.says(null), "");
});
