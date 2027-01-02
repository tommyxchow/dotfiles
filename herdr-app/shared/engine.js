// What every panel does for the one script engine they share, as it loads: counts itself, puts two sound steps in the engine, and says so when a draw
// ran out of memory. What starts a fresh engine is in fresh-engine.js, which only Docs, the sidebar and the tabs need. This file imports nothing, since
// motion.js has it and nearly every file has that one: with fresh-engine.js there, 19 files imported each other in a circle and were one piece
// of 485 KB (pieces.mjs).

// Up to 0.1.21 the engine never frees what a filter or find on `map.values()`, a set or any other iterator turns down. As such an engine is
// dropped it finds that still there and ends Herdr's whole window, as on 2026-12-26 (guide/code.md, "What ends the whole window"). So both are
// made of steps that free what they pass. For every panel, and before any draws, since this file loads with the first one.
const steps = globalThis.Iterator?.prototype;
if (steps) {
  steps.filter = function (keep) {
    return this.flatMap((one, at) => (keep(one, at) ? [one] : []));
  };
  steps.find = function (is) {
    let at = 0;
    for (const one of { [Symbol.iterator]: () => this }) if (is(one, at++)) return one;
  };
}

// Every panel's own copy of this file adds one as it loads. A new engine starts without it. One from before the lines above has no `sound`: it may
// hold such things already, so nothing here may have it dropped.
export const all = (globalThis.tcEngine ??= {
  id: Math.random().toString(36).slice(2, 10),
  loads: 0,
  told: 0,
  held: [],
  busy: 0,
  sound: true,
});
all.loads += 1;
all.started ??= Date.now();

// From a draw's catch, before even formatting its error. A later successful draw can't make dropping this engine safe.
export function ranOut() {
  all.exhausted = true;
  all.held.length = 0;
}
