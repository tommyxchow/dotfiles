// The animal every agent is (worn.js has which): its drawings, which are its picture wherever it's named or stands, whatever program it runs.
//
// They're in tc-docs: `animal-lion-14.svg` for beside a name, on a grid of 14, and the big one on a grid of 18 by 17 cells of 2px, facing right
// with its feet on the last row, for Home and the hills. That one also `naps`, `peeks` with an eye open, and `calls` with a paw up, and it's a `ghost` on Halloween.
//
// To change one, or add one: each drawing is a few boxes on whole pixels, a color each, that show on a dark and a light window. An animal is known by one
// thing at that size, a mane or a horn, and by its outline, so make that thing larger than life. A new one needs all six and its line here.

import { div, image } from "gpui-kit";
import { HEAD } from "./holidays.js";

// How many cells `tall` it stands, how many `low`er it lies, where a day's hat sits, as the middle of its head and how far down that starts, and how far
// in its `back` or tail begins, up where the sign of one that needs you stands.
export const ANIMALS = {
  giraffe: { tall: 15, low: 3, head: [12.5, 2], back: 3 },
  cat: { tall: 13, low: 3, head: [12.5, 1] },
  dog: { tall: 13, low: 3, head: [12, 0], back: 1 },
  wolf: { tall: 14, low: 3, head: [12.5, 1] },
  tiger: { tall: 13, low: 3, head: [13.5, 1], back: 1 },
  rhino: { tall: 13, low: 3, head: [12.5, 2], back: 1 },
  seal: { tall: 12, low: 0, head: [13, 0], back: 3 },
  lion: { tall: 13, low: 3, head: [11.5, 0] },
  raccoon: { tall: 13, low: 3, head: [12.5, 1] },
  capybara: { tall: 14, low: 3, head: [12, 3], back: 3 },
  elephant: { tall: 13, low: 3, head: [11, 0] },
  zebra: { tall: 15, low: 3, head: [12, 1] },
  penguin: { tall: 14, low: 2, head: [9.5, 0], back: 2 },
  octopus: { tall: 13, low: 0, head: [9, 0], back: 1 },
  fox: { tall: 14, low: 3, head: [13, 2] },
  narwhal: { tall: 12, low: 0, head: [8.5, 4] },
};
const CELL = 2,
  WIDE = 18 * CELL,
  HIGH = 17 * CELL,
  LEFT = -3, // It's wider than the square of 30 it stands in, by as much at either side,
  FEET = 25, // and its feet are where every figure's are, this far down it.
  SIGN = 12 + 3; // How wide the sign of one that needs you is, and what's between them.

const file = (name, pose) => `mods/tc-docs/animal-${name}-${pose}.svg`;
// The one beside words, at 14 or twice that.
export const smallAnimal = (name, size) => image(file(name, 14)).size(size).flex_none();
// Where that sign goes, in px of its square: as far from each of them.
export const signBeside = (name) => LEFT + CELL * (ANIMALS[name].back ?? 0) - SIGN;
// How it's drawn for what a figure does (figure.js).
const POSES = { stands: "stands", nap: "naps", peek: "peeks", cheer: "calls", waves: "calls" };

// Where a day's `one` (holidays.js) goes on it, in px of that square. It's as many px large as it's drawn, since an animal's head is smaller than a
// figure's, and in the middle of that, but for what's held, by its shoulder, and what's `behind` all of it.
const placed = ({ tall, low, head: [x, y] }, { w, h, top, behind, isHeld }, isLow) => {
  const over = FEET + CELL * ((isLow ? low : 0) - tall);
  return behind
    ? { left: Math.round(15 - w / 2), top: FEET - h - 15 }
    : { left: Math.round(LEFT + x * CELL - (isHeld ? 13 : w / 2)), top: over + CELL * y + top - HEAD };
};
// It has a face of its own, so a turkey's beak is left out.
const wornOn = (today) => (today?.wears ?? []).filter(({ isFace }) => !isFace);

// How far it comes up over that square, in px of it, with what it wears that day.
export const over = (name, today) =>
  Math.max(CELL * ANIMALS[name].tall - FEET, ...wornOn(today).map((one) => -placed(ANIMALS[name], one, false).top));

// One in a square of `size`, in a figure's `pose`, with what it wears `today`.
export function animal(name, pose, size, today = null) {
  const px = size / 30,
    isLow = pose === "nap" || pose === "peek",
    drawn = (path, left, top, w, h) =>
      image(path)
        .absolute()
        .left(left * px)
        .top(top * px)
        .w(w * px)
        .h(h * px),
    own = drawn(file(name, today?.is ?? POSES[pose]), LEFT, FEET - HIGH, WIDE, HIGH),
    put = (isBehind) =>
      wornOn(today)
        .filter(({ behind = false }) => behind === isBehind)
        .map((one) => {
          const { left, top } = placed(ANIMALS[name], one, isLow);
          return drawn(`mods/tc-docs/${one.art}.svg`, left, top, one.w, one.h);
        });
  return div()
    .relative()
    .size_full()
    .children([...put(true), own, ...put(false)]);
}
