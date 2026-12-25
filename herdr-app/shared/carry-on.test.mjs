// Run: node --test herdr-app/shared/carry-on.test.mjs
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { earlier, takeOver, together } from "./carry-on.js";

beforeEach(() => (globalThis.TC_CARRIES_ON = true));
setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc"),
  collect = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise((done) => setImmediate(done));
      gc();
    }
  };
afterEach(() => {
  delete globalThis.TC_CARRIES_ON;
  delete globalThis.tcCarriesOn;
});

test("a panel's next copy starts with what the one before it knew, and nothing else of it", () => {
  const was = { questions: ["Push it?"], heights: new Map([["a", 40]]), timer: 7 },
    is = { questions: [], heights: new Map(), timer: null, news: "own" };
  assert.equal(takeOver("inbox", was, ["questions", "heights", "news"]), false, "the first has nobody before it");
  assert.equal(takeOver("inbox", is, ["questions", "heights", "news"]), true);
  assert.deepEqual([is.questions, is.heights.get("a"), is.timer, is.news], [["Push it?"], 40, null, "own"]);
  const last = {};
  takeOver("inbox", last, ["questions"]);
  assert.equal(last.questions, is.questions, "and so on from there");
});

test("copies of the same code keep one thing together, and newer code its own", () => {
  const make = () => ({ read: new Map() }),
    one = together("log", "a", make);
  assert.equal(together("log", "a", make), one);
  const newer = together("log", "b", make);
  assert.notEqual(newer, one);
  assert.deepEqual(newer, { read: new Map() });
});

test("without the code's name each copy is on its own, as in a panel that's many files", () => {
  const make = () => ({});
  assert.notEqual(together("log", undefined, make), together("log", undefined, make));
  delete globalThis.TC_CARRIES_ON;
  assert.notEqual(together("log", "a", make), together("log", "a", make));
  const is = { questions: [] };
  takeOver("inbox", { questions: [1] }, ["questions"]);
  assert.equal(takeOver("inbox", is, ["questions"]), false);
});

test("of many pages the next one finds each that's still there, the newest last", () => {
  const [one, two, three] = [{ active: "a" }, { active: "b" }, { active: "a" }];
  assert.deepEqual(earlier("page", one), []);
  assert.deepEqual(earlier("page", two), [one]);
  assert.deepEqual(earlier("page", three), [one, two]);
  delete globalThis.TC_CARRIES_ON;
  assert.deepEqual(earlier("page", {}), []);
});

test("what doesn't fit newer code is given back, but not what the panel has read itself since", async () => {
  const { giveBack, takeOver, trying } = await import("./carry-on.js?fits"),
    was = { board: { rows: "older" }, news: "older" },
    is = { board: null, news: null };
  assert.equal(giveBack(), false, "with nothing handed on an error is its own");
  takeOver("inbox", was, ["board", "news"]);
  takeOver("inbox", is, ["board", "news"]);
  is.news = "read";
  trying(() => is.board.rows.map(String));
  assert.deepEqual(is, { board: null, news: "read" });
  assert.equal(giveBack(), false, "and only once");
});

test("what a panel has read itself is its own, also where it's the very same", async () => {
  const { giveBack, reads, takeOver } = await import("./carry-on.js?own"),
    was = { board: "the board", news: "older" },
    is = { board: null, news: null };
  takeOver("inbox", was, ["board", "news"]);
  assert.equal(reads(was, "board"), false, "the first was lent nothing");
  takeOver("inbox", is, ["board", "news"]);
  assert.equal(reads(is, "board"), true);
  assert.equal(reads(is, "board"), false);
  giveBack();
  assert.deepEqual(is, { board: "the board", news: null });
});

test("a size is kept when the rest is given back, since Herdr won't say it again", async () => {
  const { giveBack, sizeAs, takeOver } = await import("./carry-on.js?sizes"),
    was = { board: "older", width: 0, heights: new Map() },
    is = { board: null, width: 0, heights: new Map() };
  takeOver("inbox", was, ["board"], ["width", "heights"]);
  Object.assign(was, { width: 1400, heights: new Map([["a", 40]]) });
  takeOver("inbox", is, ["board"], ["width", "heights"]);
  assert.equal(giveBack(), true);
  assert.deepEqual([is.board, is.width, is.heights.get("a")], [null, 1400, 40]);
  sizeAs(is, { width: null, heights: new Map([["a", { tall: 40 }]]) });
  assert.deepEqual([is.width, is.heights.get("a")], [1400, 40], "what newer code wouldn't take for a size is left out");
});

test("a page that starts long after its panel's code can still give back what it was lent", async (t) => {
  const { giveBack, lendTo } = await import("./carry-on.js?late");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 60_000 });
  const page = { sizes: null };
  lendTo(page, { sizes: "older" });
  t.mock.timers.tick(9_000);
  assert.equal(giveBack(), true);
  assert.equal(page.sizes, null);
  lendTo(page, { sizes: "older" });
  t.mock.timers.tick(11_000);
  assert.equal(giveBack(), false, "and by then an error is its own");
});

test("a page that's closed doesn't lose the others", async () => {
  const open = { active: "a" };
  earlier("page", open);
  (() => earlier("page", { active: "b" }))();
  await collect();
  assert.deepEqual(earlier("page", {}), [open]);
});

test("nothing handed on stays in memory for it", async () => {
  const { lendTo } = await import("./carry-on.js?memory"),
    there = [];
  for (let i = 0; i < 3; i++)
    (() => {
      const page = {};
      lendTo(page, { docs: { page } });
      there.push(new WeakRef(page));
    })();
  await collect();
  assert.deepEqual(
    there.map((ref) => ref.deref()),
    [undefined, undefined, undefined],
  );
});
