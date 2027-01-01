import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";

const { staysBehind, stillAsked, tourOf, walkAlong, walkBack, walkFrom, walkNow, walkOn, walkPast, walkAt } =
  await loadMod("../shared/tour.js");
const ask = (id, more = {}) => ({ id, path: null, ...more });
const ids = (asks) =>
  tourOf(asks)
    .map(({ id }) => id)
    .join(" ");

test("the walk has quick questions first, what a stopped session waits on before the rest, and a doc's own together", () => {
  const asks = [
    ask("look", { path: "/a.md", picture: true }),
    ask("yes-1"),
    ask("doc-1", { path: "/b.md" }),
    ask("look-too", { path: "/a.md" }),
    ask("stopped", { stopped: true }),
    ask("doc-2", { path: "\\b.md" }),
    ask("stopped-look", { path: "/c.md", picture: true, stopped: true }),
  ];
  assert.equal(ids(asks), "stopped yes-1 doc-1 doc-2 stopped-look look look-too");
});

test("it leaves out what has gone, is on its way, live already or set aside, and not one with a pick you didn't send", () => {
  const out = ["sent", "busy", "live", "aside"].map((why) => ask(why, { [why]: true }));
  assert.equal(ids([...out, ask("open"), ask("picked", { answered: true })]), "open picked");
});

test("the count goes up as each is dealt with, and one you skip comes back at the end, once", () => {
  const asks = ["a", "b", "c"].map((id) => ask(id)),
    says = (walk) => Object.values(walkAt(walk)).join(" ");
  let walk = walkFrom(asks);
  assert.equal(says(walk), "a 1 3");
  walk = walkOn(walk, asks, { skip: true });
  assert.equal(says(walk), "b 1 3");
  asks[1].sent = true;
  walk = walkOn(walk, asks);
  asks[2].aside = true;
  walk = walkOn(walk, asks);
  assert.equal(says(walk), "a 3 3");
  assert.equal(walkAt(walkOn(walk, asks, { skip: true })).at, null, "the only one left isn't asked over and over");

  const two = ["a", "b"].map((id) => ask(id));
  walk = walkOn(walkOn(walkFrom(two), two, { skip: true }), two, { skip: true });
  assert.deepEqual([says(walk), says(walkOn(walk, two, { skip: true }))], ["a 1 2", "b 2 2"]);
});

test("one answered elsewhere is passed over, one asked meanwhile is last, and the one that's up stays till you go on", () => {
  const asks = ["a", "b", "c"].map((id) => ask(id)),
    walk = walkFrom(asks);
  asks[0].sent = asks[1].sent = true;
  asks.unshift(ask("new"));
  const now = walkNow(walk, asks);
  assert.deepEqual([now.left, now.done], [["a", "c", "new"], ["b"]]);
  assert.deepEqual(walkBack(walkOn(walk, asks), "b"), { left: ["c", "new", "b"], done: ["a"], skipped: [] });
});

test("one dealt with elsewhere gives way to what else its doc asks, and not to one you skipped", () => {
  const asks = [ask("a", { doc: "d", sent: true }), ask("b"), ask("c", { doc: "d" })],
    walk = { left: ["a", "b", "c"], done: [], skipped: [] };
  assert.deepEqual(walkPast(walk, asks, "d"), { left: ["c", "b"], done: ["a"], skipped: [] });
  assert.deepEqual(walkPast({ ...walk, skipped: ["c"] }, asks, "d").left, ["b", "c"]);
  assert.deepEqual(walkPast(walk, asks, undefined).left, ["b", "c"]);
});

test("a question keeps its place when it goes by another id, and HQ's own stay while HQ is closed", () => {
  const to = { address: "hq" },
    line = ask("push it?", { number: "5", to, onBoard: true }),
    inDoc = ask("doc 20", { number: "20", to, doc: "d", key: "k", path: "/d.md" }),
    was = [line, inDoc],
    walk = { ...walkFrom(was), skipped: ["doc 20"] };
  const reworded = ask("push it now?", { number: "5", to, onBoard: true }),
    onBoard = { ...inDoc, id: "line 20", onBoard: true };
  assert.deepEqual(walkAlong(walk, was, [onBoard, reworded]), {
    left: ["push it now?", "line 20"],
    done: [],
    skipped: ["line 20"],
  });
  assert.equal(walkAlong(walk, was, was), walk);
  assert.equal(walkAlong(walk, was, [ask("another", { number: "6", to })]), walk, "one that's gone is gone");

  const names = (asks) => asks.map(({ id }) => id);
  assert.deepEqual(names(stillAsked([line, onBoard], { hq: false, asks: [inDoc] })), ["doc 20", "push it?"]);
  assert.deepEqual(names(stillAsked([line, onBoard], { hq: true, asks: [inDoc] })), ["doc 20"]);
});

const inDoc = (id, more = {}) => ask(id, { doc: "d", key: `key ${id}`, path: "/d.md", ...more });

test("an answer stays behind when you set its question aside, or skipped it and haven't been back to it", () => {
  const asks = ["a", "b", "c", "d"].map((id) => inDoc(id));
  let walk = walkOn(walkFrom(asks), asks, { skip: true, says: "yes" });
  walk = walkOn(walk, asks, { aside: true, says: "yes" });
  const stays = (id, says) => staysBehind(walk, inDoc(id), says);
  assert.deepEqual([stays("a", "yes"), stays("a", "no")], [true, false]);
  assert.deepEqual([stays("b", "yes"), stays("b", "no")], [true, true]);
  assert.deepEqual([stays("c", "yes"), stays("d", "yes")], [false, false]);
  assert.equal(staysBehind(walk, { doc: "d", key: "key a" }, "yes"), true, "also before the sidebar has said its id");
  const back = walkBack(walk, "a");
  assert.deepEqual([back.skipped, staysBehind(back, asks[0], "yes")], [[], false], "nor once you sent it in vain");
  walk = walkOn(walkOn(walk, asks), asks);
  assert.equal(walk.left[0], "a");
  assert.equal(stays("a", "yes"), false, "it's up again");
  const two = ["a", "b"].map((id) => inDoc(id));
  walk = walkFrom(two);
  for (let i = 0; i < 3; i++) walk = walkOn(walk, two, { skip: true, says: "yes" });
  assert.deepEqual([walk.left, staysBehind(walk, two[0], "yes")], [["b"], true], "also once it's only in the Inbox");
  const older = { left: ["b"], done: [], skipped: ["a"] };
  assert.equal(staysBehind(older, two[0], "yes"), true, "nor from an older walk");
  assert.equal(staysBehind(older, { doc: "d", key: "key a" }, "yes"), true, "which can't say which one it was");
});

test("one you skipped with no answer yet goes once it has one", () => {
  const asks = [inDoc("a"), inDoc("b")],
    walk = walkOn(walkFrom(asks), asks, { skip: true, says: null });
  assert.equal(staysBehind(walk, asks[0], "yes"), false);
});

test("one you skipped stays behind by the id it has now, also once the walk is through with it", () => {
  const was = [inDoc("a", { number: "5" }), inDoc("b")];
  let walk = walkFrom(was);
  for (let i = 0; i < 3; i++) walk = walkOn(walk, was, { skip: true, says: "yes" });
  const now = [{ ...was[0], id: "a, reworded" }, was[1]];
  walk = walkAlong(walk, was, now);
  assert.equal(staysBehind(walk, now[0], "yes"), true);
  assert.deepEqual(walk.held.map(({ id }) => id).sort(), ["a, reworded", "b"]);
});

test("one you set aside and took back can go again, once the sidebar has said both", () => {
  const was = [inDoc("a"), inDoc("b")],
    said = [inDoc("a", { aside: true }), inDoc("b")],
    walk = walkOn(walkFrom(was), was, { aside: true });
  assert.equal(staysBehind(walk, was[0], "yes"), true);
  const heard = walkAlong(walk, was, said);
  assert.deepEqual([heard.held, staysBehind(heard, said[0], "yes")], [[], true]);
  assert.equal(staysBehind(walkAlong(heard, said, was), was[0], "yes"), false);
});
