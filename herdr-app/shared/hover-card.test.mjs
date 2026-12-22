import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, findAll, kids, style, text } from "../test/fake-host.mjs";

const { HoverCards } = await loadMod("../shared/hover-card.js");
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
  assert.equal(style(says(), "max_h"), 478);
  assert.equal(style(kids(says())[0], "flex_none"), true, "squeezed to the card, there would be nothing to scroll");
  assert.deepEqual([style(says(), "py"), style(kids(says())[0], "py")], [undefined, 12], "padding on what scrolls, or the card ends in empty space");
  const first = cards.scroll;
  let soon = 0; cx.timer.after = (ms) => { soon += ms < 100; };
  cards.enter("b", "row", cx);
  assert.notEqual(cards.scroll, first);
  assert.equal(soon, 1, "looks at its fade once more, since it had no size yet");
  const second = cards.scroll;
  cards.leave("b", "row", cx); cards.enter("b", "card", cx);
  assert.equal(cards.scroll, second, "from its row into the card, it stays where it is");
  cards.leave("b", "card", cx); cards.warm = false; cards.enter("b", "row", cx);
  assert.notEqual(cards.scroll, second, "closed and opened again, it's back at its top");
});
