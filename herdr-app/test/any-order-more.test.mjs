// More rounds of any-order.test.mjs, on GitHub alone, which has the time.
import { rounds } from "./any-order.mjs";
import { begins } from "./your-words.mjs";

if (process.env.CI)
  rounds("no word is lost, sent twice, or sent after it was taken back, also in more rounds", {
    from: 101,
    runs: 8,
    begins,
  });
