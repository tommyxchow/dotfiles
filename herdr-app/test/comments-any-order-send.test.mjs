import { rounds } from "./any-order.mjs";
import { sendsOnly } from "./your-comments.mjs";

const { SEED } = process.env;
rounds("a comment goes once, whatever becomes of the page that sends it", {
  from: Number(SEED ?? 1),
  runs: Number(process.env.RUNS ?? (SEED ? 1 : 4)), // Each is twice as long as one of the others.
  begins: sendsOnly,
});
