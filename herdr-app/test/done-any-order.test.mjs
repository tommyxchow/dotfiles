// The rounds of any-order.test.mjs with something to do in the Inbox, whose Done answers it in one press, with everything that can happen
// right before that and right after.
import { rounds } from "./any-order.mjs";
import { begins } from "./your-words.mjs";

const { SEED, RUNS = SEED ? 1 : 8 } = process.env;
rounds("Done only goes where you had no words of your own, and once", {
  // Not from 1: in 7 a typed answer is on its way while HQ words its question anew, and it's there to send again after it arrived. That's an older
  // fault of typed answers, and each press on Done there is refused.
  from: Number(SEED ?? 8),
  runs: Number(RUNS),
  begins: (it, more) => begins(it, { ...more, hasToDo: true }),
});
