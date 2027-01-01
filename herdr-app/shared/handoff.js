// The last seconds of a script engine, as Herdr puts a fresh one in its place. Both run side by side for a while, and the old one still gets your keys.

export const SWAP_MS = 60_000; // A guess at the longest that takes.
// Whether a fresh engine is about to take this one's place. Any letter can be the last that gets here then, and what's written down by then is what the
// fresh one goes on with. fresh-engine.js says so right before: when in `ownAt`, and in `held` what it fills the memory with, if there's any left.
// It's asked with each letter, so Herdr isn't: each call to it is one more that can stop the letter.
export const isSwapping = () => {
  const { held, ownAt } = globalThis.tcEngine ?? {};
  return Boolean(held?.length) || Math.abs(Date.now() - ownAt) < SWAP_MS;
};
