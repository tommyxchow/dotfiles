// Reads Herdr's shared state once for a stretch of work. Herdr copies a value whole each time it's
// asked for, so a draw or a timer that asks again for each doc or piece spends most of its time copying.

import {
  agents as agentsNow,
  panes as panesNow,
  setShared,
  shared,
  spaces as spacesNow,
  terminals as terminalsNow,
} from "herdr";

let held = null,
  since = 0, // What's been read in the stretch under way, by key, and when it began.
  most = 0; // And how long it may go on.
// Less than Herdr lets a draw go on, which is about 50ms. One it cuts off never gets to its `finally`, and a click
// after it has to find what's kept now, or it would write over an answer. Work that goes on longer reads afresh.
const LONGEST = 40;
const under = () => held && Date.now() - since < most;

// What's under `key`, to read and never to change. A change goes through `write`.
export function read(key) {
  if (!under()) return shared(key);
  if (!held.has(key)) held.set(key, shared(key));
  return held.get(key);
}
export function write(key, value) {
  held?.delete(key);
  setShared(key, value);
}

// How long a timer's step may go on from its start, as Herdr cuts that off at 500ms.
export const TIMER = 400;
// Runs `work` with each key read at most once, and again after a `write`. It can't wait on anything,
// since what another mod writes meanwhile wouldn't be seen. `longest` is what's left of a timer's step.
export function oneRead(work, longest = LONGEST) {
  if (under()) return work();
  held = new Map();
  since = Date.now();
  most = longest;
  try {
    return work();
  } finally {
    held = null;
  }
}

// The same for the lists Herdr hands out whole at each asking, over a tenth of a millisecond apiece with a few sessions open: in
// one draw they can't change, so it asks once. In a press or a timer each asking is a new one, since a command may just have run.
// They're to read and never to change.
export const inDraw = (draw) =>
  oneRead(() => {
    held.drawn = true;
    return draw();
  });
const once = (now) => () => {
  if (!under() || !held.drawn) return now();
  if (!held.has(now)) held.set(now, now());
  return held.get(now);
};
// And for what's worked out from them, under `key`, which several of the things done in one draw each want.
export function onceADraw(key, make) {
  if (!under() || !held.drawn) return make();
  if (!held.has(key)) held.set(key, make());
  return held.get(key);
}
export const terminals = once(terminalsNow),
  agents = once(agentsNow),
  panes = once(panesNow),
  spaces = once(spacesNow);
