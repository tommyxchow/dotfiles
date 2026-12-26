// The rounds of any-order.test.mjs with your requests on Home as a board, and the switch to the list and back pressed in between.
import { rounds } from "./any-order.mjs";
import { begins } from "./your-words.mjs";

const { SEED, RUNS = SEED ? 1 : 8 } = process.env;
rounds("on the board no word is lost, sent twice, or sent after it was taken back, whatever happens in between", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  begins: (it, more) => begins(it, { ...more, asBoard: true }),
});
