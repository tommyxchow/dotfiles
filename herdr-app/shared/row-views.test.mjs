import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, nested, text } from "../test/fake-host.mjs";

const { RowViews } = await loadMod("../shared/row-views.js"), { HoverCards } = await loadMod("../shared/hover-card.js"), { tipOn } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js"), { theme } = await import("herdr"), { div } = await import("gpui-kit");

// A list whose rows are views of their own, except those in `inList`, and what each redraw is of.
function list(ids, inList = []) {
  const motion = new Motion(), views = new RowViews(), cards = new HoverCards(), told = [], drew = [], waits = [];
  let now = 0;
  const cx = { new: (View, props) => nested(View, props, cx), notify: (one) => told.push(one ? [...views.views].find(([, own]) => own.entity === one)?.[0] ?? "gone" : "here"), spawn() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  cards.redraw = () => told.push("list");
  const row = (t, id) => { drew.push(id); return cards.card(id, t, div().id(`the-${id}`).child(id).map(tipOn(t, `icon-${id}`, "Pin")), () => `about ${id}`, { beside: true }); };
  const it = { ids, inList, cards, views, told, drew,
    draw: () => views.drawing(cx, () => { const t = Object.assign(Object.create(theme()), motion.on(theme(), cx)); return div().children(it.ids.map((id) => (it.inList.includes(id) ? row(t, id) : views.row(t, id, (t) => row(t, id))))); }),
    pass: (ms) => { const until = now + ms; for (;;) { const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waits.splice(waits.indexOf(due), 1); now = due.at; due.fn(cx); } now = until; },
    over: (id, on = true) => find(it.draw(), `row-${id}`).handlers.on_hover(on, cx),
    up: () => { const root = it.draw(); return ids.filter((id) => find(root, `${id}-inside`)).join(); } };
  it.draw(); it.pass(0); told.length = 0; drew.length = 0;
  return it;
}

test("the list draws none of its rows again once each is a view of its own", () => {
  host.reset({});
  const it = list(["a", "b"]);
  it.draw();
  assert.deepEqual(it.drew, []);
  assert.equal(text(it.draw()), "ab");
  it.pass(0);
  assert.deepEqual([...new Set(it.told)], ["a", "b"], "but tells each one, since what it shows can have changed");
});

test("going from one row to the next draws those two, and not the list", () => {
  const it = list(["a", "b", "c"]);
  it.over("a"); it.pass(700);
  assert.equal(it.up(), "a");
  it.told.length = 0; it.over("b");
  assert.deepEqual([...new Set(it.told)], ["a", "b"]);
  assert.equal(it.up(), "b");
});

test("a card that goes from a row in the list to one of its own, or back, leaves none behind", () => {
  const it = list(["a", "b"], ["a"]);
  it.over("a"); it.pass(700); it.told.length = 0;
  it.over("b");
  assert.deepEqual([...new Set(it.told)], ["list", "b"]);
  it.told.length = 0; it.over("a");
  assert.deepEqual([...new Set(it.told)], ["b", "list"]);
});

test("a row that goes takes its card with it, and one that comes back is drawn anew", () => {
  const it = list(["a", "b"]);
  it.over("b"); it.pass(700); assert.equal(it.up(), "b");
  const { entity } = it.views.views.get("b");
  it.ids = ["a"]; it.draw(); it.pass(0);
  assert.equal(entity.released, true);
  assert.equal(it.cards.on, null);
  it.ids = ["a", "b"]; it.draw(); it.pass(0);
  assert.equal(it.up(), "");
  assert.equal(text(it.draw()), "ab");
});

test("a card gives way to the tooltip of a control in its own row", () => {
  const it = list(["a"]), cx = { notify() {}, timer: { after() {} } };
  it.over("a"); it.pass(700);
  const layer = findAll(it.draw(), (el) => el.elementId === "the-a")[0].tipLayer;
  layer.handlers.on_mouse_move({ position: { x: 1, y: 1 }, bounds: { x: 0, y: 0, width: 9, height: 9 } }, cx);
  assert.equal(it.cards.yields(), true);
});

test("a row that goes into the list with its card up, or out of it, lets the card go, since Herdr never says the pointer left", () => {
  for (const [from, to] of [[[], ["a"]], [["a"], []]]) {
    const it = list(["a", "b"], from);
    it.over("a"); it.pass(700); assert.equal(it.up(), "a");
    it.inList = to; it.draw(); it.pass(50);
    assert.equal(it.up(), "");
    it.over("a"); it.pass(700); assert.equal(it.up(), "a", "and it opens again");
  }
});

test("a draw that's cut off changes no row, not even one that starts before the last is settled", () => {
  const it = list(["a", "b"]), b = it.views.views.get("b").entity;
  it.draw();
  assert.throws(() => it.views.drawing({}, () => { it.views.row({}, "a", () => div()); throw new Error("interrupted"); }));
  it.pass(0);
  assert.equal(b.released, false);
  const { entity } = it.views.views.get("a");
  assert.throws(() => it.views.drawing({ timer: { after() { assert.fail("asked for a look at its rows"); } } }, () => { throw new Error("interrupted"); }));
  assert.equal(entity.released, false);
});

test("a check draws the rows in the list, since it's gone before a view could be made", () => {
  host.reset({ checking: true });
  const views = new RowViews(), el = views.drawing({ timer: { after() {} } }, () => div().child(views.row({}, "a", () => div().id("plain"))));
  assert.equal(kids(el)[0].elementId, "plain");
  host.reset({});
});
