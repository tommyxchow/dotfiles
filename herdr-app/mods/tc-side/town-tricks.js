// What one of them does now and then on the hills with nobody pointing at them (town-roam.js): what it does at its work, once (shared/animal-moves.js), or
// for the few here something that takes longer or needs more room. It's a few drawings, `animal-tiger-leaps.svg` and so on in tc-docs, each `ms` long.
//
// To add one: draw its frames on the grid of shared/animals.js, and say there where the head is if that moves.

import { MOVES, drawingsOf as drawingsIn, frameOf } from "./shared/animal-moves.js";

const OWN = {
  // Stretches, low and then high.
  cat: { ms: 280, goes: ["bows", "bows", "bows", "arches", "arches", "arches"] },
  // Chases its tail.
  dog: { ms: 140, goes: Array.from({ length: 12 }, (_, i) => ["one", "two", "one-left", "two-left"][i % 4]) },
  // Wags, pounces and walks back.
  tiger: {
    ms: 140,
    goes: [
      "low",
      "wags",
      "low",
      "wags",
      ["leaps", 4, 3],
      ["leaps", 9, 4],
      ["leaps", 14, 2],
      ["low", 16, 0],
      ["low", 16, 0],
      ["stands", 16, 0],
      ["steps-left", 12, 0],
      ["stands-left", 8, 0],
      ["steps-left", 4, 0],
      "stands-left",
    ],
  },
  // A short charge.
  rhino: {
    ms: 140,
    goes: [
      "low",
      "low",
      ["runs", 2, 0],
      ["low", 5, 0],
      ["runs", 9, 0],
      ["low", 13, 0],
      ["runs", 16, 0],
      ["stands", 17, 0],
      ["stands", 17, 0],
      ["steps-left", 13, 0],
      ["stands-left", 9, 0],
      ["steps-left", 5, 0],
      ["stands-left", 2, 0],
      "stands",
    ],
  },
};
export const trickOf = (wears) => OWN[wears] ?? MOVES[wears] ?? null;
// What the one called `wears` does at step `i` of it, as { as, on, up }, or null once that's over.
export function trickAt(wears, i) {
  const now = trickOf(wears)?.goes[i];
  return now ? frameOf(now) : null;
}
// Every drawing it takes, once each.
export const drawingsOf = (wears) => drawingsIn(trickOf(wears));
// How many cells to its right it goes, and whether that takes room beside it: more than there is between any two.
export const farOf = (wears) => Math.max(0, ...(trickOf(wears)?.goes ?? []).map((one) => frameOf(one).on));
export const goesFar = (wears) => farOf(wears) > 5;
