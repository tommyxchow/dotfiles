// How long a test waits for what should happen, in one place, so a slow computer makes a test slower and never red. The same
// tests took 1.7 times as long on one of GitHub's Windows machines as on the next, and in the week to 2026-12-31 a test there gave up too
// soon 25 times, each time with a number of its own.
//
//   await until(() => came)                    the usual one: until it's so, checked again and again, and it fails if it never is
//   for (const waits = patience(); !came && waits();) await step()      for a loop that does something of its own meanwhile
//   execFile(..., { timeout: PATIENCE })       for a program that could hang
//
// A wait ends the moment it's over, so a long one costs a passing test nothing. A limit that is what the test is about, like how long a
// hook may take, stays a number in that test.
import assert from "node:assert/strict";

export const PATIENCE = process.env.CI ? 120_000 : 60_000;

// A test sets the clock and the timers to its own.
const now = performance.now.bind(performance),
  { setImmediate, setTimeout } = globalThis;

// Says whether there's still time, counted from here.
export function patience() {
  const end = now() + PATIENCE;
  return () => now() < end;
}

// Gives back what `there` came to. Most come within a few turns, and what a disk or a program does is looked at every 5 ms after those.
export async function until(there, says = String(there)) {
  const waits = patience();
  for (let turns = 0; ; turns++) {
    const it = await there();
    if (it) return new Promise((done) => setImmediate(done, it)); // What came with it is done too.
    assert.ok(waits(), `it never came in ${PATIENCE / 1000} seconds: ${says}`);
    await new Promise((done) => (turns < 100 ? setImmediate(done) : setTimeout(done, 5)));
  }
}
