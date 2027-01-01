// One text typed letter by letter, and corrected, while its box is taken away and comes back: the sidebar and Docs start over, once or twice, the
// other of two windows is hidden, shown or closed, yours is minimized, Herdr closes, and a request goes to a session and back with a key every few milliseconds. In the end it's kept
// once, exactly as typed. any-order.test.mjs has whole words, which can't tell "Ship tod" and "today" apart, and seldom a key in the frame a box closes.
//
//   RUNS=200 node --test herdr-app/test/typed-through.test.mjs     more of them
//   STOPS=0.1 has Herdr stop one save in ten, right before it or right after, as on a busy computer
//   SEED=17 SAYS=1 node --test herdr-app/test/typed-through.test.mjs     one again, with what it did
import { typedThrough } from "./typed-through.fixture.mjs";

typedThrough(1);
