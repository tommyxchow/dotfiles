// The one thing each animal does that no other does, on the hills (town-roam.js): the lion roars, the seal balances a ball. It's a few drawings,
// `animal-lion-roars.svg` and so on in tc-docs, each `ms` long. An entry is a drawing, or [drawing, how far on, how far up] in cells of 2px.
//
// To add one: draw its frames on the grid of shared/animals.js, and say there where the head is if that moves. To stop them all, empty the list.

export const TRICKS = {
  // Eats from a tree.
  giraffe: { ms: 280, goes: ["up", "up", "leaf", "chew", "leaf", "chew", "chew"] },
  // Stretches, low and then high.
  cat: { ms: 280, goes: ["bows", "bows", "bows", "arches", "arches", "arches"] },
  // Chases its tail.
  dog: { ms: 140, goes: Array.from({ length: 12 }, (_, i) => ["one", "two", "one-left", "two-left"][i % 4]) },
  // Howls at the moon.
  wolf: { ms: 280, goes: ["rests", "lifts", "howls", "howls", "lifts", "howls", "howls", "rests"] },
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
  // Balances a ball.
  seal: { ms: 280, goes: ["on", "up", "high", "up", "on", "up", "high", "up", "on"] },
  // Roars, and its mane shakes.
  lion: {
    ms: 140,
    goes: ["opens", "roars", "shakes", "roars", "shakes", "roars", "shakes", "roars", "shakes", "opens"],
  },
};
// What the one called `wears` does at step `i` of it, as { as, on, up }, or null once that's over.
export function trickAt(wears, i) {
  const now = TRICKS[wears]?.goes[i];
  if (!now) return null;
  const [as, on = 0, up = 0] = [now].flat();
  return { as, on, up };
}
// Every drawing it takes, once each.
export const drawingsOf = (wears) => [...new Set(TRICKS[wears].goes.map((one) => [one].flat()[0]))];
// Whether that takes room beside it.
export const goesFar = (wears) => Boolean(TRICKS[wears]?.goes.some((one) => Array.isArray(one)));
