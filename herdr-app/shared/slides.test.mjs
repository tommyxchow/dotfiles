import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, loadMod, style, text } from "../test/fake-host.mjs";

const { Slides, glideAt } = await loadMod("../shared/slides.js");
const FILLS = { page: "#111", lit: "#222" };
const tallOf = (id) => (id[0] === "#" ? 30 : 20);

// A list of rows 20 tall under headings 30 tall, with a clock that runs what is due when told to. `draw` says where each one is seen,
// whichever box draws it.
function list() {
  const slides = new Slides(),
    waits = [],
    cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ ms, fn }) } };
  let drawn = new Map(),
    rests = {};
  const carried = (id) => {
    for (const [by, el] of drawn) {
      const [copy] = findAll(el, (one) => /^goes-/.test(one.elementId) && one.elementId.endsWith(`-${id}`));
      if (copy) return { by, copy };
    }
  };
  const seen = (id) => {
    const own = drawn.get(id),
      it = carried(id);
    if (it) return rests[it.by] + style(drawn.get(it.by), "top") + style(it.copy, "top");
    return own && rests[id] + style(own, "top");
  };
  const draw = (order, inside = {}, quiet = false) => {
    slides.look(order, new Map(Object.entries(inside)), new Set(order.filter((id) => id[0] === "#")), cx, quiet);
    drawn = new Map(order.map((id) => [id, slides.place(id, [id], FILLS, (gone) => [`${gone} again`])]));
    let y = 0;
    rests = Object.fromEntries(order.map((id) => [id, (y += tallOf(id)) - tallOf(id)]));
    const at = Object.fromEntries([...order, ...Object.keys(inside)].map((id) => [id, seen(id)]));
    for (const [id, el] of drawn) el.handlers?.on_size_change?.({ height: tallOf(id) }, cx);
    return at;
  };
  const next = () => {
    const soonest = Math.min(...waits.map(({ ms }) => ms));
    waits
      .splice(
        waits.findIndex(({ ms }) => ms === soonest),
        1,
      )[0]
      .fn(cx);
  };
  return { slides, draw, next, waits, el: (id) => drawn.get(id), carried };
}
const near = (one, other) => assert.ok(Math.abs(one - other) < 1e-9, `${one} is not ${other}`);
const BEFORE = ["#working", "a", "b", "#idle", "c"],
  AFTER = ["#working", "b", "#idle", "a", "c"],
  WAS = { "#working": 0, a: 30, b: 50, "#idle": 70, c: 100 };

test("a row that changes group starts where it was and goes with what makes room for it, over them all", () => {
  const l = list();
  assert.deepEqual(l.draw(BEFORE), WAS);
  assert.deepEqual(l.draw(AFTER), WAS, "nothing has moved yet");
  assert.equal(l.carried("a").by, "c", "the last one draws it, so it's over the rest");
  assert.equal(style(l.el("a"), "h"), 20, "its place is kept");
  assert.equal(style(find(l.carried("a").copy, `lit-a-${l.slides.turn}`), "bg"), FILLS.lit);
  l.next();
  const there = { "#working": 0, b: 30, "#idle": 50, a: 80, c: 100 };
  assert.deepEqual(l.draw(AFTER), there, "and then all go at once");
  l.next();
  assert.deepEqual(l.draw(AFTER), there);
  assert.equal(l.carried("a"), undefined, "it's in its own place again");
  assert.equal(style(l.el("b"), "bg"), undefined);
  assert.equal(l.waits.length, 0, "and it rests");
  assert.deepEqual(l.draw(BEFORE), there, "the way up starts where it was too");
  assert.equal(l.carried("a").by, "c");
});

test("one that goes into a folded group is seen going under the rest to its heading, and one that comes out starts there", () => {
  const l = list(),
    without = ["#working", "b", "#idle"];
  l.draw(["#working", "a", "b", "#idle"]);
  const at = l.draw(without, { a: "#idle" });
  assert.deepEqual(at, { "#working": 0, a: 30, b: 50, "#idle": 70 }, "all where they stood");
  const { by, copy } = l.carried("a");
  assert.deepEqual(
    [by, style(copy, "opacity"), text(copy)],
    ["#working", 1, "a again"],
    "the first one draws it, so it's under the rest",
  );
  assert.equal(style(l.el("b"), "bg"), FILLS.page);
  l.next();
  assert.deepEqual(l.draw(without, { a: "#idle" }), { "#working": 0, b: 30, "#idle": 50, a: 50 });
  assert.equal(style(l.carried("a").copy, "opacity"), 0);
  l.next();
  l.draw(without, { a: "#idle" });
  assert.ok(!l.carried("a"));
  assert.equal(l.draw(["#working", "a", "b", "#idle"]).a, 50);
  assert.equal(style(l.el("a"), "opacity"), 0, "it fades in on the way");
});

test("a list nobody saw change, or that has a row it knows no height of, just changes", () => {
  const l = list(),
    after = { "#working": 0, b: 30, "#idle": 50, a: 80, c: 100 };
  l.draw(BEFORE);
  assert.deepEqual(l.draw(AFTER, {}, true), after);
  l.slides.tall.delete("b");
  assert.deepEqual(l.draw(BEFORE), WAS);
  assert.equal(l.waits.length, 0);
  assert.deepEqual(l.draw(["#working", "new", "b", "#idle", "a", "c"]), {
    ...after,
    new: 30,
    b: 50,
    "#idle": 70,
    a: 100,
    c: 120,
  });
});

test("turned around on the way, a row goes on from where it is", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const l = list();
  l.draw(BEFORE);
  l.draw(AFTER);
  l.next();
  l.draw(AFTER);
  t.mock.timers.tick(60);
  const still = glideAt(60);
  assert.ok(still > 0.2 && still < 0.8);
  near(l.draw(BEFORE).a, 80 - 50 * still);
});

test("one on its way into a folded group turns around from where it is, and goes on when another one changes", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const goes = () => {
    const l = list();
    l.draw(["#working", "a", "b", "c", "#idle"]);
    l.draw(["#working", "b", "c", "#idle"], { a: "#idle" });
    l.next();
    l.draw(["#working", "b", "c", "#idle"], { a: "#idle" });
    t.mock.timers.tick(60);
    return l;
  };
  const still = glideAt(60),
    was = 70 - 40 * still; // It went from 30 to its heading at 70.
  const back = goes();
  near(back.draw(["#working", "a", "b", "c", "#idle"]).a, was);
  const seen = style(back.el("a"), "opacity");
  assert.ok(seen > 0 && seen < 1, "it's half faded already");

  const on = goes().draw(["#working", "c", "#idle"], { a: "#idle", b: "#idle" });
  near(on.a, was);
  near(on.b, 30 + 20 * still);
});

test("one that closes on its way into a folded group is gone at once", () => {
  const l = list();
  l.draw(["#working", "a", "b", "#idle"]);
  l.draw(["#working", "b", "#idle"], { a: "#idle" });
  l.draw(["#working", "b", "#idle"]);
  assert.equal(l.carried("a"), undefined);
});

test("a group that shows for the first time is as tall as the others", () => {
  const l = list();
  l.draw(BEFORE);
  assert.deepEqual(l.draw(["#needs", "a", "#working", "b", "#idle", "c"]), { ...WAS, "#needs": 0 });
});

test("what changed while the list was out of sight isn't shown moving", () => {
  const l = list();
  l.draw(BEFORE);
  l.slides.forget();
  assert.deepEqual(l.draw(AFTER), { "#working": 0, b: 30, "#idle": 50, a: 80, c: 100 });
});
