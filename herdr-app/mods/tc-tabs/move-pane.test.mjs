import { test } from "node:test";
import assert from "node:assert/strict";
import { apart, beside, moved } from "./move-pane.mjs";

const pane = (id, more) => ({ type: "block", id: `p-${id}`, content: { terminal: id }, ...more });
const share = (weight) => ({ size: { weight } });
const tab = (id, children, more) => ({ id, name: "", root: { type: "row", id, children }, ...more });
const saved = (...tabs) => ({
  spaces: [
    { id: "s", tabs },
    { id: "other", tabs: [tab("far", [pane("f")])] },
  ],
});
// A tab's panes as Herdr has them, each with its share: "row(a 0.5, column(b 1, c 1) 0.5)".
const drawn = (node) => {
  const own = node.children ? `${node.type}(${node.children.map(drawn).join(", ")})` : node.id.replace("p-", "");
  return node.size ? `${own} ${node.size.weight}` : own;
};
const tabs = (doc, space = 0) => Object.fromEntries(doc.spaces[space].tabs.map(({ id, root }) => [id, drawn(root)]));

test("a tab goes on the side it was dropped on, and its own tab goes", () => {
  for (const [side, is] of [
    ["left", "row(b 0.5, a 0.5)"],
    ["right", "row(a 0.5, b 0.5)"],
    ["top", "row(column(b 1, a 1))"],
    ["bottom", "row(column(a 1, b 1))"],
  ]) {
    const doc = saved(tab("one", [pane("a")]), tab("two", [pane("b")]));
    assert.equal(beside(doc, "two", "p-a", side).tab, "one");
    assert.deepEqual(tabs(doc), { one: is }, side);
  }
});

test("only the pane it lands beside gives up room, and the rest of a split keeps its own", () => {
  const split = () => tab("one", [pane("a", share(3)), pane("docs", share(1))]);
  const next = saved(split(), tab("two", [pane("b")]));
  beside(next, "two", "p-docs", "left");
  assert.deepEqual(tabs(next), { one: "row(a 3, b 0.5, docs 0.5)" });
  const under = saved(split(), tab("two", [pane("b")]));
  beside(under, "two", "p-a", "bottom");
  assert.deepEqual(tabs(under), { one: "row(column(a 1, b 1) 3, docs 1)" });
});

test("a tab that's split comes whole, in the room of one pane", () => {
  const two = () => tab("two", [pane("b", share(1)), pane("c", share(3))]);
  const along = saved(tab("one", [pane("a")]), two());
  beside(along, "two", "p-a", "right");
  assert.deepEqual(tabs(along), { one: "row(a 0.5, b 0.125, c 0.375)" });
  const over = saved(tab("one", [pane("a")]), two());
  beside(over, "two", "p-a", "top");
  assert.deepEqual(tabs(over), { one: "row(column(row(b 1, c 3) 1, a 1))" });
});

test("a pane gets a tab right after its own, with the name you gave the one it had, and no older one", () => {
  const doc = saved(tab("one", [pane("a")]), tab("two", [pane("b")], { name: "Linux" }), tab("three", [pane("c")]));
  beside(doc, "two", "p-a", "left", "Linux");
  assert.equal(doc.spaces[0].tabs[0].root.children[0].title, "Linux"); // The bar over it says so meanwhile.
  const { tab: id } = apart(doc, "p-b");
  assert.deepEqual(
    doc.spaces[0].tabs.map((one) => one.id),
    ["one", id, "three"],
  );
  assert.equal(doc.spaces[0].tabs[1].name, "Linux");
  assert.deepEqual(tabs(doc), { one: "row(a 1)", [id]: "row(b)", three: "row(c)" });
  beside(doc, id, "p-a", "left", "Mac");
  apart(doc, "p-b");
  assert.equal(doc.spaces[0].tabs[1].name, "Mac");
});

test("a name Herdr gave a tab isn't put on its session, and a page keeps its own title", () => {
  const files = { content: { mod: "tc-files" }, title: "shop" },
    doc = saved(
      tab("one", [pane("a")]),
      tab("two", [pane("b")], { name: "Claude Code" }),
      tab("three", [pane("c", files)], { name: "Files" }),
    );
  beside(doc, "two", "p-a", "left");
  assert.equal(doc.spaces[0].tabs[0].root.children[0].title, undefined);
  apart(doc, "p-b");
  assert.equal(doc.spaces[0].tabs[1].name, "");
  beside(doc, "three", "p-a", "right", "Files");
  apart(doc, "p-c", "Files");
  const { name, root } = doc.spaces[0].tabs[1];
  assert.deepEqual([name, root.children[0].title], ["Files", "shop"]);
});

test("what a pane leaves takes its room, and a split of one gives way to what's in it", () => {
  const doc = saved(
    tab("one", [pane("a", share(3)), { type: "column", id: "in", children: [pane("b"), pane("c")], ...share(1) }]),
  );
  const { tab: first } = apart(doc, "p-c");
  assert.equal(tabs(doc).one, "row(a 3, b 1)");
  assert.equal(tabs(doc)[first], "row(c)");
  apart(doc, "p-b");
  assert.equal(tabs(doc).one, "row(a 4)");
});

test("what can't move says why and changes nothing", () => {
  const doc = () => saved(tab("one", [pane("a")]), tab("two", [pane("b")]));
  for (const [change, why] of [
    [(it) => beside(it, "gone", "p-a", "left"), /tab has closed/],
    [(it) => beside(it, "two", "p-gone", "left"), /dropped it on has closed/],
    [(it) => beside(it, "far", "p-a", "left"), /another space/],
    [(it) => beside(it, "one", "p-a", "left"), /already in this tab/],
    [(it) => beside(it, "two", "p-a", "middle"), /no side/],
    [(it) => apart(it, "p-gone"), /pane has closed/],
    [(it) => apart(it, "p-a"), /tab of its own already/],
  ]) {
    const it = doc();
    assert.throws(() => change(it), why);
    assert.deepEqual(it, doc());
  }
});

// Where Herdr keeps its tabs, with what else happens there: `then[n]` runs after the write number n, and `refuse` says which are too late.
function herdr(doc, { then = {}, refuse = [], live = ["a", "b"] } = {}) {
  const it = { doc, version: 1, writes: 0 };
  it.call = async (method, given) => {
    if (method === "terminal.list")
      return {
        terminals: ["a", "b", "c"].map((address) => ({ address, state: live.includes(address) ? "live" : "ended" })),
      };
    if (method === "doc.get") return { value: structuredClone(it.doc), version: it.version };
    it.writes += 1;
    if (refuse.includes(it.writes) || given.version !== it.version)
      throw Object.assign(new Error("the document changed"), { kind: "conflict" });
    it.doc = structuredClone(given.value);
    it.version += 1;
    then[it.writes]?.(it);
    return {};
  };
  return it;
}
const start = () => saved(tab("one", [pane("a")]), tab("two", [pane("b")])),
  toA = (doc) => beside(doc, "two", "p-a", "right"),
  BESIDE = { one: "row(a 0.5, b 0.5)" },
  now = async () => {};

test("a write that's too late, or that Herdr's own next one leaves out, is made again on what's there then", async () => {
  const late = herdr(start(), { refuse: [1, 2] });
  assert.equal(await moved(late.call, toA, now), "one");
  assert.deepEqual(tabs(late.doc), BESIDE);
  // Herdr saved the tabs as it still had them, with one more it had just opened.
  const lost = herdr(start(), {
    then: {
      1: (it) => {
        it.doc = saved(...start().spaces[0].tabs, tab("three", [pane("c")]));
        it.version += 1;
      },
    },
  });
  assert.equal(await moved(lost.call, toA, now), "one");
  assert.deepEqual(tabs(lost.doc), { ...BESIDE, three: "row(c)" });
});

test("a program left with no pane at all gets a tab of its own, and one that has ended doesn't", async () => {
  const drops = {
    1: (it) => {
      it.doc = saved(tab("one", [pane("a")]));
      it.version += 1;
    },
  };
  const parked = herdr(start(), { then: drops });
  await moved(parked.call, toA, now);
  assert.deepEqual(Object.values(tabs(parked.doc)), ["row(a)", "row(b)"]);
  const ended = herdr(start(), { then: drops, live: ["a"] });
  await moved(ended.call, toA, now);
  assert.deepEqual(Object.values(tabs(ended.doc)), ["row(a)"]);
});

test("a program is never left with no tab, though a write came too late after one that was lost, or the last one was lost", async () => {
  const back = (it) => {
      it.doc = start();
      it.version += 1;
    },
    without = (it) => {
      it.doc = saved(tab("one", [pane("a")]));
      it.version += 1;
    };
  // Its write was undone, the next one refused, and by then Herdr had saved the tabs with its pane in none.
  const between = herdr(start(), { then: { 1: back }, refuse: [2] }),
    { call } = between;
  between.call = async (...given) => {
    try {
      return await call(...given);
    } catch (err) {
      without(between);
      throw err;
    }
  };
  await moved(between.call, toA, now);
  assert.deepEqual(Object.values(tabs(between.doc)), ["row(a)", "row(b)"]);

  const last = herdr(start(), { then: { 1: back, 2: back, 3: back, 4: back, 5: back, 6: without } });
  await moved(last.call, toA, now);
  assert.deepEqual(Object.values(tabs(last.doc)), ["row(a)", "row(b)"]);
  const kept = herdr(start(), { then: { 1: back, 2: back, 3: back, 4: back, 5: back } });
  assert.equal(await moved(kept.call, toA, now), "one", "the last one that stays counts");
});

test("each program of a split tab is watched to the end, also one that already has a tab of its own", async () => {
  const split = () => saved(tab("one", [pane("a")]), tab("two", [pane("b"), pane("c")])),
    without = (it) => {
      it.doc = saved(tab("one", [pane("a")]), tab("two", [pane("b")]));
      it.version += 1;
    },
    it = herdr(split(), { then: { 1: without, 3: without }, live: ["a", "b", "c"] });
  await moved(it.call, toA, now);
  assert.match(Object.values(tabs(it.doc)).join(" "), /c/);
});

test("it gives up after a while and says so, with every pane where it was", async () => {
  const busy = herdr(start(), { refuse: Array.from({ length: 20 }, (_, i) => i + 1) });
  await assert.rejects(moved(busy.call, toA, now), /kept saving/);
  assert.deepEqual(busy.doc, start());
});
