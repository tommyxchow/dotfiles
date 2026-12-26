// The rounds of any-order.test.mjs with your requests on Home as a board, where the switch to the list and back is pressed in between, columns
// scroll, and requests go from one column to another.
import { rounds } from "./any-order.mjs";
import { begins } from "./your-words.mjs";

// Enough of them that a column has more than fits.
const MORE = [3, 4, 5, 6, 7, 8, 9].map((n) => ({
  id: `ask-${n}`,
  title: `Request ${n} with a title of two lines or three`,
}));
const { SEED, RUNS = SEED ? 1 : 8 } = process.env;
rounds("on the board no word is lost, sent twice, or sent after it was taken back, whatever happens in between", {
  from: Number(SEED ?? 1),
  runs: Number(RUNS),
  known: {
    6: "HQ words a question anew while your changed answer to it is on its way, and the answer that went looks unsent again. Not the board's: it was so before columns scrolled",
    7: "sometimes a key that comes right as a request's note closes by itself throws and is dropped, also before columns scrolled. Its fix waits on tommyxchow/note-late-key",
  },
  begins: (it, more) => begins(it, { ...more, asBoard: true, extra: MORE }),
});
