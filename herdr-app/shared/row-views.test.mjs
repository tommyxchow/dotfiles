import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, kids, nested, screen, text } from "../test/fake-host.mjs";

const { RowViews, onView } = await loadMod("../shared/row-views.js"), { HoverCards } = await loadMod("../shared/hover-card.js"), { tipOn } = await loadMod("../shared/tip.js");
const { Motion } = await import("./motion.js"), { theme } = await import("herdr"), { div } = await import("gpui-kit");

// A list whose rows are views of their own, except those in `inList`, and what each redraw is of.
function list(ids, inList = []) {
  const motion = new Motion(), views = new RowViews(), cards = new HoverCards(), told = [], drew = [], waits = [];
  let now = 0;
  const cx = { new: (View, props) => nested(View, props, cx), notify: (one) => told.push(one ? [...views.views].find(([, own]) => own.entity === one)?.[0] ?? "gone" : "here"), spawn() {}, timer: { after: (ms, fn) => waits.push({ at: now + ms, fn }) } };
  cards.redraw = () => told.push("list");
  const row = (t, id) => { drew.push(id); return cards.card(id, t, div().id(`the-${id}`).child(id).map(tipOn(t, `icon-${id}`, "Pin")), () => `about ${id}`, { beside: true }); };
  const it = { cx, ids, inList, cards, views, told, drew,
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
  it.told.length = 0; it.pass(120); // The first one's card stays until the next one's is there.
  assert.ok(it.told.includes("a") && it.told.includes("b") && !it.told.includes("list"), `${it.told}`); assert.equal(it.up(), "b");
});

test("a row that goes just as the pointer comes onto it leaves no other row's card or tooltip behind", () => {
  const it = list(["a", "b"]);
  it.over("a"); it.pass(700); it.over("b"); assert.equal(it.up(), "a,b");
  it.ids = ["a"]; it.draw(); it.told.length = 0; it.pass(0);
  assert.ok(it.told.includes("a"), "told to draw itself without it"); assert.equal(it.up(), "");
  const at = (y) => ({ position: { x: 5, y: y + 5 }, bounds: { x: 0, y, width: 20, height: 20 } }), icon = (id) => find(it.draw(), `the-${id}`).tipLayer, tips = () => findAll(icon("a"), (n) => n.kind === "popup").length;
  it.ids = ["a", "b"]; it.draw(); it.pass(0); it.over("a", false);
  icon("a").handlers.on_mouse_move(at(0), it.cx); it.pass(700); assert.equal(tips(), 1);
  icon("a").handlers.on_hover(false, it.cx); icon("b").handlers.on_mouse_move(at(50), it.cx); icon("b").handlers["on_mouse_down left"]({}, it.cx);
  assert.equal(tips(), 1); it.pass(400); assert.equal(tips(), 0, "it goes by itself");
});

// Which tooltips show in each of the next draws, 16ms apart, as the pointer goes over `x-` and `y-` in rows of their own.
function tips(ids) {
  const it = list(ids), waited = [], motion = new Motion(), views = new RowViews(); let now = 0;
  const cx = { ...it.cx, new: (View, props) => nested(View, props, cx), notify() {}, timer: { after: (ms, fn) => waited.push({ at: now + ms, fn }) } };
  const draw = () => views.drawing(cx, () => div().children(ids.map((id) => views.row(Object.assign(Object.create(theme()), motion.on(theme(), cx)), id, (t) => div().children(["x", "y"].map((c) => div().id(`${c}-${id}`).map(tipOn(t, `${c}-${id}`, `${c}${id}`))))))));
  const frame = screen(draw, cx), layer = (id) => find(draw(), id).tipLayer, box = (id) => ({ x: id[0] === "x" ? 0 : 24, y: 30 * ids.indexOf(id.slice(2)), width: 20, height: 20 });
  const pass = (ms) => { const until = now + ms; for (;;) { const due = waited.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0]; if (!due) break; waited.splice(waited.indexOf(due), 1); now = due.at; due.fn(cx); } now = until; };
  let on = null;
  const to = (id) => { const b = box(id), was = on; on = id; if (was) layer(was).handlers.on_hover(false, cx); layer(id).handlers.on_mouse_move({ position: { x: b.x + 5, y: b.y + 5 }, bounds: b }, cx); };
  const shows = (n) => Array.from({ length: n }, () => { pass(16); return frame().join("+"); });
  draw(); pass(0); to(`x-${ids.at(-1)}`); pass(700); shows(3);
  return { to, shows };
}

test("a tooltip the pointer comes back to before the next row's was there stays", () => {
  const { to, shows } = tips(["b", "a"]);
  to("x-b"); shows(1); to("x-a");
  assert.deepEqual([...new Set(shows(40))], ["xa"]);
});

test("a third control before the second one's tooltip was there leaves only its own", () => {
  const same = tips(["b", "a"]);
  same.to("x-b"); same.shows(1); same.to("y-b"); const one = same.shows(20);
  const rows = tips(["c", "b", "a"]);
  rows.to("x-b"); rows.to("x-c"); const three = rows.shows(20);
  for (const [draws, end] of [[one, "yb"], [three, "xc"]]) { const at = draws.indexOf(end); assert.ok(at > 0 && at < 5, `${draws}`); assert.deepEqual(draws, draws.map((_shows, i) => (i < at ? "xa" : end))); }
});

test("a row that goes as the pointer comes onto it takes down the card of a row the list draws itself", () => {
  const it = list(["a", "b"], ["a"]);
  it.over("a"); it.pass(700); it.over("b"); it.ids = ["a"]; it.draw(); it.told.length = 0; it.pass(0);
  assert.ok(it.told.includes("here"), `${it.told}`); assert.equal(it.up(), "");
});

test("a tooltip goes straight from one row to the next, though each row has its own", () => {
  const it = list(["a", "b"]), box = (id) => ({ x: 0, y: id === "a" ? 0 : 50, width: 20, height: 20 });
  const icon = (id) => find(it.draw(), `the-${id}`).tipLayer, says = () => ["a", "b"].filter((id) => findAll(icon(id), (n) => n.kind === "popup").length).join();
  const onto = (id) => { const { x, y } = box(id); icon(id).handlers.on_mouse_move({ position: { x: x + 5, y: y + 5 }, bounds: box(id) }, it.cx); }, off = (id) => icon(id).handlers.on_hover(false, it.cx);
  onto("a"); it.pass(700); assert.equal(says(), "a");
  off("a"); it.pass(100); onto("b"); assert.equal(says(), "a,b", "the first stays until the next is laid out");
  it.told.length = 0; it.pass(120); assert.equal(says(), "b"); assert.ok(it.told.includes("a"), "and its row is drawn without it");
  it.pass(1000); assert.equal(says(), "b");
  off("b"); it.pass(160); assert.equal(says(), ""); onto("a"); it.pass(599); assert.equal(says(), "", "and once it has gone the next one waits again");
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

test("a row that looks the same isn't drawn again until the theme changes, and is made anew once the view was on something else", () => {
  const motion = new Motion(), views = new RowViews(), told = [], cx = { new: (View, props) => nested(View, props, cx), notify: (row) => row && told.push(row), spawn() {}, timer: { after: (_ms, fn) => fn(cx) } };
  const draw = () => { told.length = 0; views.drawing(cx, () => div().child(views.row(motion.on(theme(), cx), "a", () => div(), { look: "same" }))); return told.length; };
  draw(); const { entity } = views.views.get("a");
  assert.equal(draw(), 0);
  host.state.theme = { ...theme(), foreground: "#123456" };
  assert.deepEqual([draw(), draw()], [1, 0]);
  views.leave(cx);
  assert.deepEqual([entity.released, views.views.size], [true, 0], "or it would come back lit where the pointer was");
  host.reset({});
});

test("what a press on the view puts off is run on the view too, and drawn", async () => {
  // As in Herdr: a timer started in a task redraws nothing by its own `cx`.
  const timers = [], drawn = [], dead = { notify() {} }, task = { notify: (view) => drawn.push(view ?? "view"), timer: { after: (_ms, fn) => timers.push(fn) } };
  const press = onView({ spawn: (fn) => fn(task) }), turn = async () => { for (let i = 0; i < 4; i++) await null; }, ran = [];
  press((cx) => { ran.push("press"); cx.timer.after(200, (cx) => { ran.push("end"); cx.notify("marker"); }); });
  await turn();
  assert.deepEqual([ran, drawn], [["press"], ["view"]]);
  timers.shift()(dead); await turn();
  assert.deepEqual([ran, drawn], [["press", "end"], ["view", "marker", "view"]]);

  let read; drawn.length = 0; task.spawn = (fn) => fn(dead);
  press((cx) => cx.spawn(async (cx) => { await new Promise((done) => { read = done; }); cx.notify(); }));
  await turn(); assert.deepEqual(drawn, ["view"]);
  read(); await turn(); await turn();
  assert.deepEqual(drawn, ["view", "view"], "and what it read shows");
});

test("a scroll bar or a menu's button is a view of its own, and so is what a turning mark needs over its row", () => {
  const motion = new Motion(), views = new RowViews(), cx = { new: (View, props) => nested(View, props, cx), notify() {}, spawn() {}, timer: { after: (_ms, fn) => fn(cx) } };
  const draw = () => views.drawing(cx, () => {
    const t = Object.assign(Object.create(theme()), motion.on(theme(), cx));
    return div().child(views.row(t, "a", () => div().child("row"), { over: div().id("ring") })).child(views.part(t, "bar", () => div().id("the-bar"), div().id("box")));
  });
  assert.equal(find(draw(), "ring"), null, "the first draw has the row in the list, which draws its own mark");
  const root = draw(), under = (id) => find(root, id);
  assert.ok(under("ring")); assert.equal(find(views.views.get("a").entity, "ring"), null, "a mark that turns in a nested view lays the whole mod out each time");
  assert.equal(kids(under("box"))[0], views.views.get("bar").entity);
  assert.ok(under("the-bar"));
});

test("a kept view stays while something else shows, so coming back doesn't make it again", () => {
  const motion = new Motion(), views = new RowViews(["kept"]), told = [], cx = { new: (View, props) => nested(View, props, cx), notify: (one) => told.push(one ?? "view"), spawn() {}, timer: { after: (_ms, fn) => fn(cx) } };
  const draw = (...ids) => { told.length = 0; return views.drawing(cx, () => { const t = Object.assign(Object.create(theme()), motion.on(theme(), cx)); return div().children(ids.map((id) => views.row(t, id, () => div().child(id), { look: "same" }))); }); };
  draw("kept", "row"); draw("other");
  assert.deepEqual([...views.views.keys()], ["kept", "other"]);
  const back = draw("kept", "other");
  assert.deepEqual(told, [], "and nothing is drawn after it");
  assert.equal(text(back), "keptother");
});

test("what was lit in a kept view is out once it's back, since Herdr never says the pointer left it", () => {
  const motion = new Motion(), views = new RowViews(["kept"]), told = [], cx = { new: (View, props) => nested(View, props, cx), notify: (one) => told.push(one), spawn() {}, timer: { after: (_ms, fn) => fn(cx) } };
  const draw = (...ids) => { told.length = 0; return views.drawing(cx, () => { const t = Object.assign(Object.create(theme()), motion.on(theme(), cx)); return div().children(ids.map((id) => views.row(t, id, () => div().child(id), { look: "same" }))); }); };
  draw("kept"); const { motion: own, entity } = views.views.get("kept");
  own.over.add("see-all"); views.putOut();
  assert.equal(own.over.size, 0);
  draw("kept"); assert.ok(told.includes(entity), "drawn again without it");
});
