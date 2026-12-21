// Reads Herdr's shared state once for a stretch of work. Herdr copies a value whole each time it's
// asked for, so a draw or a timer that asks again for each doc or piece spends most of its time copying.

import { shared, setShared } from "herdr";

let held = null; // What's been read in the stretch under way, by key.

// What's under `key`, to read and never to change. A change goes through `write`.
export function read(key) {
  if (!held) return shared(key);
  if (!held.has(key)) held.set(key, shared(key));
  return held.get(key);
}
export function write(key, value) { held?.delete(key); setShared(key, value); }

// Runs `work` with each key read at most once, and again after a `write`. It can't wait on anything,
// since what another mod writes meanwhile wouldn't be seen.
export function oneRead(work) {
  if (held) return work();
  held = new Map();
  try { return work(); } finally { held = null; }
}
