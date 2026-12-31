// The comments you write on docs, with everything that can happen to them in any order (any-order.mjs, your-comments.mjs).
//
//   RUNS=500 node --test herdr-app/test/comments-any-order*.test.mjs     more of them
//   SEED=17 node --test herdr-app/test/comments-any-order*.test.mjs      the one that failed, and with WORD=w7 where that word was after each step
//   STOPS=0.05 has Herdr stop one save in twenty that a timer makes, right before it or right after
import { test } from "node:test";
import assert from "node:assert/strict";
import { rounds } from "./any-order.mjs";
import { begins, replacedIn } from "./your-comments.mjs";
import { pairs } from "./your-pairs.mjs";

const { SEED, RUNS = SEED ? 1 : 8 } = process.env;
rounds("no word of a comment is lost or sent twice, whatever happens in between", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins,
});
rounds("a pin over a pair goes on its own picture through saves and reloads", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins: (it) => pairs(it, true),
});
test("a word a rewritten comment still says isn't counted as replaced, so losing it later shows", () => {
  assert.deepEqual(replacedIn("w1 w2", "w1 w6 w7"), ["w2"]);
  assert.deepEqual(replacedIn("w1", "w1 w6"), []);
  assert.deepEqual(replacedIn("w1", "w6"), ["w1"]);
});
