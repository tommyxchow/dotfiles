// Send takes what you confirmed and nothing else, with everything that can happen between the press and the message in any order (any-order.mjs,
// your-sends.mjs).
//
//   RUNS=500 node --test herdr-app/test/sends-any-order.test.mjs     more of them
//   SEED=17 node --test herdr-app/test/sends-any-order.test.mjs      the one that failed
//   WINDOWS=2 has a second window in every round, and WINDOWS=1 in none, where it's about one in three
import { rounds } from "./any-order.mjs";
import { begins } from "./your-sends.mjs";

const { SEED, RUNS = SEED ? 1 : 8 } = process.env;
rounds("a Send takes just what it was pressed with, to who it was for, once", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins,
});
