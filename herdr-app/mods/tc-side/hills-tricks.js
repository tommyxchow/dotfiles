// What an animal does on the hills (hills-crew.js, hills-roam.js), each as a few of the drawings its sheet has (herdr-app/pets.mjs), `ms` long each. An entry is a
// drawing, or [drawing, how far on, how far up] in cells, and it's back where it stood at the end. No Herdr imports, so Node can test it.
//
// To change what one does, change its line. Its large self on Home has its own in shared/animal-moves.js.

import { frameOf } from "./shared/animal-moves.js";
import { inCoats } from "./shared/agent-animals.js";

const [A, B] = ["works", "works-b"],
  run = [A, [B, 2], [A, 4], [B, 5], [`${A}-left`, 4], [`${B}-left`, 2], `${A}-left`, "stands", "stands", "stands"],
  now = (a, b, n = 1) => Array.from({ length: n }, () => [a, b]).flat();
// At its work, over and over. One at rest is as in the first of them.
export const MOVES = inCoats({
  // Prowls, there and back.
  tiger: {
    ms: 280,
    goes: [
      A,
      [B, 1],
      [A, 2],
      [B, 3],
      [A, 4],
      [A, 4],
      [`${A}-left`, 4],
      [`${B}-left`, 3],
      [`${A}-left`, 2],
      [`${B}-left`, 1],
    ],
  },
  lion: { ms: 280, goes: [A, A, A, B, "stands", "stands"] }, // Roars.
  elephant: { ms: 280, goes: [...now(A, B, 3), "stands", "stands"] }, // Sprays its back.
  giraffe: { ms: 280, goes: [A, A, B, A, B, B] }, // Eats from a tree.
  panda: { ms: 280, goes: [A, A, B, A, B, B] }, // Eats bamboo.
  bear: { ms: 280, goes: [...now(A, B, 2), A, A] }, // Scratches its back.
  wolf: { ms: 280, goes: [A, A, A, B, A, A, B, B] }, // Howls.
  gorilla: { ms: 140, goes: [...now(A, B, 4), ...Array(6).fill(A)] }, // Beats its chest.
  dog: { ms: 140, goes: [...now(A, B, 5), A, A, A, A] }, // Digs.
  cat: { ms: 280, goes: [A, A, A, B, A, B] }, // Stalks a mouse.
  dolphin: { ms: 280, goes: [A, B, "steps", "stands", "stands", "stands"] }, // Leaps, and dives back in.
  whale: { ms: 280, goes: [...now(A, B, 2), "stands", "stands", "stands", "stands"] }, // Spouts.
  // Springs up off all four.
  zebra: {
    ms: 140,
    goes: [[A, 0, 1], [A, 0, 1], B, "stands", [A, 0, 1], [A, 0, 1], B, ...Array(5).fill("stands")],
  },
  horse: { ms: 140, goes: run }, // Gallops, there and back.
  // Paws the ground, charges, and backs off.
  rhino: {
    ms: 140,
    goes: [
      ...[A, B, A, B, [A, 3], [B, 5], [B, 5], [B, 5]],
      ...[[A, 4], [B, 3], [A, 2], [B, 1], "stands", "stands", "stands"],
    ],
  },
  fox: { ms: 280, goes: [[A, 0, 1], [B, 1], [B, 1], B, B, B] }, // Pounces.
  koala: { ms: 280, goes: [A, A, B, B] }, // Climbs a trunk.
  penguin: { ms: 280, goes: [...now(A, "stands", 3), "stands", "stands"] }, // Flaps.
  seal: { ms: 280, goes: [...now(A, B, 2), B, B] }, // Tosses a fish.
  raccoon: { ms: 280, goes: [A, B] }, // Washes what it found.
  capybara: { ms: 280, goes: [A, A, B, B, B] }, // Grazes.
  octopus: { ms: 280, goes: [A, A, B, B, A, "stands", "stands", "stands"] }, // Changes color.
  narwhal: { ms: 280, goes: [A, A, B, B] }, // Lifts its tusk.
  eagle: { ms: 280, goes: [A, B, A, B, B, B] }, // Beats its wings, and glides.
  // Hops, there and back.
  kangaroo: {
    ms: 140,
    goes: [
      ...[A, [A, 1, 1], [B, 2], [A, 3], [A, 4, 1], [B, 5]],
      ...[[`${A}-left`, 4], [`${A}-left`, 3, 1], [`${B}-left`, 2], [`${A}-left`, 1], `${B}-left`],
      ...["stands", "stands", "stands"],
    ],
  },
  monkey: { ms: 280, goes: [A, A, B, B] }, // Sits in its hot spring.
  turtle: { ms: 280, goes: [A, "stands", B, B, "stands", "stands"] }, // Rows with its flippers.
});
// What some do now and then in place of that.
const OWN = inCoats({
  // Chases its tail.
  dog: {
    ms: 140,
    goes: now("stands", "faces", 1).concat(["stands-left", "bows-left"], now("stands", "faces"), [
      "stands-left",
      "bows-left",
    ]),
  },
  // Pounces and walks back.
  tiger: {
    ms: 140,
    goes: [
      ...["bows", "bows", "bows", ["stands", 3, 2], ["stands", 7, 3], ["stands", 11, 1], ["bows", 12], ["bows", 12]],
      ...[["stands-left", 12], ["steps-left", 9], ["stands-left", 6], ["steps-left", 3], "stands-left"],
    ],
  },
  // A short charge.
  rhino: {
    ms: 140,
    goes: [
      ...["bows", "bows", [A, 2], [B, 5], [A, 8], [B, 11], ["stands", 12], ["stands", 12]],
      ...[["stands-left", 12], ["steps-left", 9], ["stands-left", 6], ["steps-left", 3], "stands-left"],
    ],
  },
});
// What any of them does once: glad that its work is done, and stretching as it wakes for more.
const ONCE = {
  joy: { ms: 140, goes: [...now("faces", ["faces", 0, 2], 2), ["faces", 0, 1], ...Array(5).fill("faces")] },
  wakes: { ms: 280, goes: ["bows", "bows", "bows", "stands"] },
};
export const trickOf = (animal, what = "trick") => ONCE[what] ?? OWN[animal] ?? MOVES[animal] ?? null;
// What the one called `animal` does at step `i` of it, as { as, on, up }, or null once that's over.
export function trickAt(animal, i, what) {
  const its = trickOf(animal, what)?.goes[i];
  return its ? frameOf(its) : null;
}
// How many cells to its right it goes, and whether that takes room beside it: more than there is between any two.
export const farOf = (animal) => Math.max(0, ...(trickOf(animal)?.goes ?? []).map((one) => frameOf(one).on));
export const goesFar = (animal) => farOf(animal) > 5;
