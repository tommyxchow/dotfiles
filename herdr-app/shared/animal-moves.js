// What each animal does while its agent works: the dog digs, the wolf howls, the whale spouts. One thing each, that no other does, so who it is and
// that it's at work both show with nothing in its hands. The first of its drawings is the one a still picture has, on Home, which goes through
// all of them once as an agent comes to a step (tc-docs/figure-moves.js). Its miniature on the hills does the same in fewer drawings (tc-side/hills-tricks.js).
//
// An entry is a drawing of `animal-<name>-<drawing>.svg` in tc-docs, or [drawing, how far on, how far up] in cells of 2px, and each is there for `ms`,
// in whole steps of 140. It's back where it stood at the end. No Herdr imports, so Node can test it.
//
// To change what one does, change its line. A new drawing is on the grid animals.js has, in the water for one that lives there.

import { inCoats } from "./agent-animals.js";

export const MOVES = inCoats({
  // Prowls low, there and back.
  tiger: {
    ms: 280,
    goes: [
      "low",
      ["creeps", 1],
      ["low", 2],
      ["creeps", 3],
      ["low", 4],
      ["wags", 4],
      ["low", 4],
      ["wags", 4],
      ["low-left", 4],
      ["creeps-left", 3],
      ["low-left", 2],
      ["creeps-left", 1],
    ],
  },
  // Shakes its mane and roars.
  lion: {
    ms: 140,
    goes: ["roars", "shakes", "roars", "shakes", "roars", "shakes", "opens", ...Array(5).fill("stands")],
  },
  // Sprays water over its back.
  elephant: { ms: 280, goes: ["sprays", "showers", "sprays", "showers", "sprays", "showers", "stands", "stands"] },
  // Eats from a tree.
  giraffe: { ms: 280, goes: ["eats", "eats", "chews", "eats", "chews", "chews"] },
  // Eats bamboo.
  panda: { ms: 280, goes: ["eats", "eats", "chews", "eats", "chews", "eats"] },
  // Scratches its back on a trunk.
  bear: { ms: 280, goes: ["scratches", "rubs", "scratches", "rubs", "scratches", "scratches"] },
  // Howls.
  wolf: { ms: 280, goes: ["howls", "howls", "howls", "lifts", "howls", "howls", "lifts", "lifts"] },
  // Beats its chest.
  gorilla: {
    ms: 140,
    goes: [...Array(4).fill(["beats", "beats-left"]).flat(), ...Array(6).fill("beats")],
  },
  // Digs.
  dog: { ms: 140, goes: [...Array(5).fill(["digs", "scoops"]).flat(), "digs", "digs", "digs", "digs"] },
  // Stalks a mouse.
  cat: { ms: 280, goes: ["stalks", "stalks", "stalks", "wiggles", "stalks", "wiggles"] },
  // Leaps, dives back in, and swims along before the next one.
  dolphin: { ms: 280, goes: ["leaps", "dives", "steps", "peeks", "peeks", "peeks", "steps", "rises"] },
  // Spouts.
  whale: { ms: 280, goes: ["spouts", "sprays", "spouts", "sprays", "stands", "stands", "stands", "stands"] },
  // Gathers itself, springs straight up off all four and lands the same way, twice, and stands.
  zebra: {
    ms: 140,
    goes: [
      ...Array(2)
        .fill(["gathers", ["gallops", 0, 3], ["gallops", 0, 3], "gathers", "stands"])
        .flat(),
      ...Array(4).fill("stands"),
    ],
  },
  // Gallops, there and back.
  horse: { ms: 140, goes: gallop("gallops", "gathers") },
  // Paws the ground, charges, and backs off for the next one.
  rhino: {
    ms: 140,
    goes: [
      ...["low", "runs", "low", "runs", ["runs", 3], ["low", 5], ["low", 5], ["low", 5]],
      ...[["runs", 4], ["low", 3], ["runs", 2], ["low", 1], "low", "low", "low"],
    ],
  },
  // Pounces nose first.
  fox: { ms: 280, goes: ["pounces", "lands", "lands", "crouches", "crouches", "crouches"] },
  // Climbs a trunk.
  koala: { ms: 280, goes: ["climbs", "climbs", "clings", "clings"] },
  // Flaps.
  penguin: { ms: 280, goes: ["flaps", "stands", "flaps", "stands", "flaps", "stands", "stands", "stands"] },
  // Tosses a fish up and catches it.
  seal: { ms: 280, goes: ["catches", "tosses", "catches", "tosses", "catches", "catches"] },
  // Washes what it found, and looks at it.
  raccoon: { ms: 280, goes: ["washes", "rinses", "washes", "rinses", "washes", "washes"] },
  // Grazes.
  capybara: { ms: 280, goes: ["grazes", "grazes", "munches", "munches", "munches"] },
  // Changes color.
  octopus: { ms: 280, goes: ["turns", "blends", "blends", "blends", "turns", "stands", "stands", "stands"] },
  // Lifts its tusk out of the water.
  narwhal: { ms: 280, goes: ["rears", "rears", "dips", "dips"] },
  // Beats its wide wings, and glides.
  eagle: { ms: 280, goes: ["soars", "glides", "soars", "glides", "glides", "glides"] },
  // Hops, there and back.
  kangaroo: {
    ms: 140,
    goes: [
      "hops",
      ["hops", 1, 1],
      ["lands", 2],
      ["hops", 3],
      ["hops", 4, 1],
      ["lands", 5],
      ["hops-left", 4],
      ["hops-left", 3, 1],
      ["lands-left", 2],
      ["hops-left", 1],
      "lands-left",
      ...Array(3).fill("stands"),
    ],
  },
  // Sits in its hot spring, with snow on its head.
  monkey: { ms: 280, goes: ["soaks", "soaks", "steams", "steams"] },
  // Rows with its long flippers.
  turtle: { ms: 280, goes: ["strokes", "stands", "sweeps", "sweeps", "stands", "stands"] },
  // HQ's: a wave goes along its body, and it rises and sinks a little like a cloud.
  dragon: { ms: 280, goes: Array.from({ length: 8 }, (_, i) => rippling("right", i)) },
});
// The dragon at the `i`th step of that wave, as it looks that way. `lookOf` is the way it looks in such a drawing.
export function rippling(look, i) {
  return [`${look}${["", "-b", "-c", "-d"][i % 4]}`, 0, [0, 0, 1, 1, 1, 1, 0, 0][i % 8]];
}
export const lookOf = (as) => as.replace(/-[bcd]$/, "");
function gallop(out, under) {
  return [
    out,
    [under, 2],
    [out, 4],
    [under, 5],
    [`${out}-left`, 4],
    [`${under}-left`, 2],
    `${out}-left`,
    ...Array(3).fill("stands"),
  ];
}
// The wheels behind what an animal at work goes on with in the agents list (animal-loop.js). Each is so large that a cell in its rim is lit and dark at once and not from one side to the other.
export const WHEEL = { size: 72, far: 28 };
export const wheelFile = (when) => `at-work-${Number.parseInt(when, 2).toString(36)}.svg`;
// An entry as { as, on, up }.
export const frameOf = (one) => {
  const [as, on = 0, up = 0] = [one].flat();
  return { as, on, up };
};
// The one a still picture has.
export const stillOf = (name) => frameOf(MOVES[name].goes[0]).as;
// Every drawing of such a list, once each.
export const drawingsOf = ({ goes }) => [...new Set(goes.map((one) => frameOf(one).as))];
