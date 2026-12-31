// Your own words in the Inbox and on Home, with everything that can happen to them in any order (any-order.mjs, your-words.mjs). GitHub does
// as many again in any-order-more.test.mjs, in a file of their own since each round's code stays in memory.
//
//   RUNS=500 node --test herdr-app/test/any-order.test.mjs     more of them
//   SEED=17 node --test herdr-app/test/any-order.test.mjs      the one that failed, and with WORD=w7 where that word was after each step
//   STOPS=0.05 has Herdr stop one save in twenty, right before it or right after, and WINDOWS=2 opens a second window, which still loses the words of an answer you're changing in about 1 round in 100 (SEED=73)
import { rounds } from "./any-order.mjs";
import { begins } from "./your-words.mjs";
import { pairs } from "./your-pairs.mjs";

const { SEED, RUNS = SEED ? 1 : 8 } = process.env;
rounds("no word is lost, sent twice, or sent after it was taken back, whatever happens in between", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins,
});
rounds("only the answer named over the pair goes, whatever was skipped", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins: pairs,
});
