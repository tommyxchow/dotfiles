// The animal every agent is (agent-animals.js has which): its drawings, which are its picture wherever it's named or stands, whatever program it runs.
//
// They're in tc-docs: `animal-lion-14.svg` for beside a name, on a grid of 14 with its edge around that, and the big one on a grid of 18 by 17 cells of 2px, facing right
// with its feet on the last row, for Home. That one also `naps`, and it's a `ghost` on Halloween. How it `sits`, `rests`, is `stuck` and `faces` you, one for
// each way its agent can be, is made from those (herdr-app/animal-states.mjs). What only it does, and so what it does at work, is in animal-moves.js. One of the sea has its bit of water under it in every
// drawing. On the hills they're miniatures with rows of their own (herdr-app/pets.mjs).
//
// To change one, or add one: each drawing is a few boxes on whole pixels, a color each, that show on a dark and a light window. An animal is known by one
// thing at that size, a mane or a horn, and by its outline, so make that thing larger than life. A new one needs all of those and its line here.

import { div, image } from "gpui-kit";
import { lookOf, stillOf } from "./animal-moves.js";
import { HEAD } from "./holidays.js";
import { HEADS as MADE } from "./loop-bits.js";
import { inCoats } from "./agent-animals.js";

// How many cells `tall` it stands, how many `low`er it lies, where a day's hat sits, as the middle of its head and how far down that
// starts. `works` is how tall it is at work, where that's more, one that `swims`
// has its patch of water in the last rows of each drawing, and one of the `shore` has none and stands beside it where there's land (`waterOf`).
export const ANIMALS = inCoats({
  tiger: { tall: 13, low: 6, head: [13, 1] },
  lion: { tall: 14, low: 4, head: [11.5, 0] },
  elephant: { tall: 13, low: 3, head: [11, 0], works: 15 },
  giraffe: { tall: 15, low: 3, head: [12.5, 2] },
  panda: { tall: 13, low: 5, head: [13, 0], works: 14 },
  bear: { tall: 13, low: 4, head: [13, 0], works: 15 },
  wolf: { tall: 13, low: 4, head: [13, 1], works: 15 },
  gorilla: { tall: 14, low: 3, head: [12, 0], works: 15 },
  dog: { tall: 15, low: 7, head: [12.5, 0] },
  eskimo: { tall: 15, low: 7, head: [12, 1] },
  collie: { tall: 15, low: 6, head: [12.5, 1] },
  cat: { tall: 13, low: 4, head: [12.5, 1] },
  dolphin: { tall: 12, low: 4, head: [12, 0], works: 14, swims: true },
  whale: { tall: 10, low: 2, head: [7.5, 1], works: 15, swims: true },
  zebra: { tall: 15, low: 4, head: [12, 1] },
  horse: { tall: 15, low: 4, head: [13.5, 1] },
  rhino: { tall: 13, low: 3, head: [12.5, 2] },
  fox: { tall: 14, low: 5, head: [12.5, 2], works: 15 },
  koala: { tall: 13, low: 3, head: [9, 1], works: 15 },
  penguin: { tall: 14, low: 2, head: [9.5, 0], shore: true },
  seal: { tall: 12, low: 5, head: [13, 0], works: 14, shore: true },
  raccoon: { tall: 14, low: 5, head: [12.5, 2] },
  capybara: { tall: 14, low: 5, head: [12, 3] },
  octopus: { tall: 13, low: 2, head: [9, 0], swims: true },
  narwhal: { tall: 12, low: 2, head: [8.5, 4], works: 15, swims: true },
  eagle: { tall: 15, low: 3, head: [11.5, 0], works: 14 },
  kangaroo: { tall: 15, low: 3, head: [12.5, 2], works: 16 },
  monkey: { tall: 15, low: 4, head: [11.5, 0] },
  turtle: { tall: 12, low: 3, head: [15.5, 2], works: 13, swims: true },
});
// HQ's dragon, longer than any of them, in a square of its own size, 36. It drifts a little over the ground, and each way it looks is there four times
// (`rippling` in animal-moves.js) for the wave that goes along its body.
const DRAGON = { tall: 18, low: 0, head: [17.5, 3] };
// Where a hat sits in those of its drawings where its head isn't where it has it standing, from the drawing's own top. One that looks left has it mirrored,
// and one with its head under water has none on.
const HEADS = inCoats({
  "tiger-low": [13, 10],
  "tiger-creeps": [13, 10],
  "tiger-wags": [13, 10],
  "giraffe-chews": [12.5, 5],
  "panda-eats": [7, 3],
  "panda-chews": [7, 3],
  "bear-scratches": [7, 3],
  "bear-rubs": [7, 4],
  "wolf-lifts": [9.5, 5],
  "wolf-howls": [9.5, 4],
  "gorilla-beats": [9, 2],
  "dog-naps": [11.5, 9],
  "dog-peeks": [11.5, 9],
  "dog-digs": [12.5, 5],
  "dog-scoops": [12.5, 6],
  "eskimo-naps": [12, 10],
  "eskimo-peeks": [12, 10],
  "eskimo-digs": [13, 4],
  "eskimo-scoops": [13, 5],
  "collie-naps": [12.5, 9],
  "collie-peeks": [12.5, 9],
  "collie-digs": [13.5, 5],
  "collie-scoops": [13.5, 6],
  "cat-stalks": [10.5, 10],
  "cat-wiggles": [10.5, 10],
  "dolphin-steps": null,
  "dolphin-leaps": [13.5, 6],
  "dolphin-dives": null,
  "dolphin-rises": [13.5, 4],
  "zebra-gallops": [14.5, 4],
  "zebra-gathers": [14.5, 4],
  "horse-gallops": [14.5, 4],
  "horse-gathers": [14.5, 4],
  "rhino-low": [11.5, 8],
  "rhino-runs": [11.5, 8],
  "fox-pounces": [13, 8],
  "fox-lands": [12.5, 12],
  "fox-crouches": [12.5, 10],
  "koala-climbs": [7.5, 5],
  "koala-clings": [7.5, 4],
  "seal-catches": [12.5, 8],
  "raccoon-washes": [11.5, 5],
  "raccoon-rinses": [11.5, 5],
  "capybara-grazes": [12.5, 9],
  "capybara-munches": [12.5, 9],
  "narwhal-rears": [12, 8],
  "narwhal-dips": [10.5, 10],
  "eagle-soars": [8.5, 3],
  "eagle-glides": [8.5, 3],
  "eagle-dips": [8.5, 3],
  "kangaroo-hops": [13.5, 3],
  "kangaroo-lands": [12.5, 6],
  "monkey-soaks": [9, 2],
  "monkey-steams": [9, 2],
  "turtle-naps": [15.5, 10],
  "turtle-peeks": [15.5, 10],
  "turtle-strokes": [15.5, 8],
});
// The pond one is at on land (`PONDS` in sky.js), or null. One that swims is that much lower in it, in px.
export const waterOf = (name) => (ANIMALS[name]?.swims ? "swims" : ANIMALS[name]?.shore ? "shore" : null),
  SINKS = 4;
export const CELL = 2; // In px, in a square of its own size.
const // Its grid and, but for under its feet, a thin dark edge around whatever is on it, or a lion would be lost in dry grass.
  EDGE = 1,
  MARGIN = 2, // What a drawing has around that grid, a whole cell, so at half its size each cell is still one pixel.
  ROWS = 17,
  WATER = 2, // Rows of it, under one that swims or dives.
  SIGN = 12 + 3; // How wide the sign of one that needs you is, and what's between them.
// The square one stands in: how large, how far over its left side the grid starts, which is as much wider at the other, and how far down it the feet are, as every
// figure's of that size.
const SQUARE = { size: 30, left: -3, feet: 25, wide: 18, rows: ROWS },
  LONG = { size: 36, left: -6, feet: 30, wide: 24, rows: 19 };
const shapeOf = (name) => ANIMALS[name] ?? DRAGON,
  squareOf = (name) => (ANIMALS[name] ? SQUARE : LONG);

// At half its size a square's grid starts half a pixel in, and Herdr rounds each box by itself, which left what's laid over a drawing a pixel off
// it (2027-01-01). So both are put on the same whole one, further left and down.
const onPixel = Math.floor;
// Where the first cell of the grid is in a square of `size`, and how large a cell is there, for what's laid over a drawing (animal-loop.js).
export function cornerOf(name, size) {
  const { size: own, left, feet, rows } = squareOf(name),
    px = size / own;
  return { left: onPixel(left * px), top: -onPixel((CELL * rows - feet) * px), px: CELL * px };
}

// The room one takes on a card, its head at the top as it stands and its feet at the bottom, and where in that its square goes, at its own `size`.
export function portrait(name) {
  const { size, left, feet, wide } = squareOf(name),
    tall = CELL * shapeOf(name).tall;
  return { size, wide: CELL * wide, tall, left: -left, top: tall - feet };
}

const file = (name, pose) => `mods/tc-docs/animal-${name}-${pose}.svg`;
// The one beside words, at 14 or twice that. The edge around it, which keeps a pale one apart from a light window or button, is past that size.
export const smallAnimal = (name, size, as = "14") => {
  const past = size / SMALL;
  return div()
    .relative()
    .size(size)
    .flex_none()
    .child(
      image(file(name, as))
        .absolute()
        .left(-past)
        .top(-past)
        .size(size + 2 * past),
    );
};
const SMALL = 14;
// How it's drawn for what a figure does (figure.js).
const POSES = { nap: "naps", peek: "peeks", cheer: "faces" };
const drawnAs = (name, pose) => (pose === "works" ? stillOf(name) : (POSES[pose] ?? pose));

// Where the sign of one that needs you, or whose work went wrong, goes, in px of its square: as far from each of them.
export const signBeside = (name) => squareOf(name).left + CELL * (MADE[name]?.starts ?? 0) - SIGN;

const LOW = new Set(["naps", "peeks"]);
// How far down that square the head of its drawing `as` starts, in px, and how far in its middle is, or null where that's under water.
export function headAt(name, as) {
  const side = as.endsWith("-left"),
    { tall, low, head } = shapeOf(name),
    { left, feet, wide, rows } = squareOf(name),
    own = HEADS[`${name}-${side ? as.slice(0, -5) : lookOf(as)}`];
  if (own === null) return null;
  const made = MADE[name];
  if (as === "peeks" && made?.naps) return headAt(name, "naps");
  if (Array.isArray(made?.[as])) return { x: left + CELL * made[as][0], y: feet - CELL * (rows - made[as][1]) };
  if (as === "busy") return headAt(name, made.works);
  if (as === "waving") return headAt(name, "faces");
  const [x, y] = own ?? [
    head[0],
    rows - tall + head[1] + (LOW.has(as) ? low : as === "rests" ? (made?.rests ?? 0) : 0),
  ];
  return { x: left + CELL * (side ? wide - x : x), y: feet - CELL * (rows - y) };
}
// Where a day's `one` (holidays.js) goes on it, in px of that square. It's as many px large as it's drawn, since an animal's head is smaller than a
// figure's, and in the middle of that, but for what's held, by its shoulder, and what's `behind` all of it.
const placed = (name, as, { w, h, top, behind, isHeld }) => {
  const { size, feet } = squareOf(name),
    at = headAt(name, as);
  if (!at) return null;
  if (behind) return { left: Math.round((size - w) / 2), top: feet - h - 15 };
  return { left: Math.round(at.x - (isHeld ? 13 : w / 2)), top: at.y + top - HEAD };
};
// It has a face of its own, so a turkey's beak is left out.
const wornOn = (today) => (today?.wears ?? []).filter(({ isFace }) => !isFace);

// How far it comes up over a square of `size`, in px, at rest, at work and as it calls, with what it wears that day.
export function over(name, size, today) {
  const { tall, works = tall } = shapeOf(name),
    px = size / squareOf(name).size;
  return (
    px *
    Math.max(
      CELL * Math.max(tall, works) - squareOf(name).feet,
      ...["stands", ...(ANIMALS[name] ? ["works", "faces"] : [])].flatMap((pose) =>
        wornOn(today).map((one) => -(placed(name, drawnAs(name, pose), one)?.top ?? 0)),
      ),
    )
  );
}

// One in a square of `size`, in a figure's `pose` or as any of its drawings, with what it wears `today`.
export function drawAnimal(name, pose, size, today = null) {
  const { size: own, left, feet, wide, rows } = squareOf(name),
    px = size / own,
    high = CELL * rows + MARGIN,
    across = CELL * wide + 2 * MARGIN,
    as = drawnAs(name, pose),
    drawn = (path, left, top, w, h) =>
      image(path)
        .absolute()
        .left(onPixel(left * px))
        .top(-onPixel(-top * px))
        .w(w * px)
        .h(h * px),
    whole = drawn(file(name, today?.is ?? as), left - MARGIN, feet - high, across, high),
    put = (isBehind) =>
      wornOn(today)
        .filter(({ behind = false }) => behind === isBehind)
        .flatMap((one) => {
          const at = placed(name, as, one);
          return at ? [drawn(`mods/tc-docs/${one.art}.svg`, at.left, at.top, one.w, one.h)] : [];
        });
  return div()
    .relative()
    .size_full()
    .children([...put(true), whole, ...put(false)]);
}
