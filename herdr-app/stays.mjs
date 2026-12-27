// Whether what stays on screen stays where it is: nothing that was there moves by itself as something opens, folds, is picked, pointed at or
// swapped for another (.claude/references/ui.md, "Nothing that stays on screen moves by itself").
//
//   node herdr-app/film.mjs stays [name... | all]     with no name only what this branch's changes move
//
// It goes by the same list as the films, a line for each (parts/moves.js), and looks at each at rest: before its press, after it and pressed back.
// What's in two of those pictures at another place has moved, and that's a fault, apart from what's under the spot that opened, which goes
// straight down with it and up again. What's in place of something else isn't looked at, only what's there both times. So it needs no list of what should stay.
import { movesOf } from "./jumps.mjs";

const SLACK = 14; // How far over the middle of a line its words start.

// A picture of the window as one number a pixel, only `[from, to]` across.
export function grayOf({ width, height, data }, [from, to] = [0, width]) {
  const wide = to - from,
    gray = Buffer.alloc(wide * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < wide; x++) {
      const at = (y * width + from + x) * 4;
      gray[y * wide + x] = (data[at] * 77 + data[at + 1] * 151 + data[at + 2] * 28) >> 8;
    }
  return { width: wide, height, data: gray };
}
const within = ([x, y, w, h], [X, Y, W, H]) => x < X + W && X < x + w && y < Y + H && Y < y + h;

// What moved from `a` to `b` that shouldn't have. `spot` is where the press was, `opens` whether something folds open or shut there, `swaps` the box
// whose whole content is another afterwards, and `from` how far in the pictures start. A card rises a little as the pointer comes to it, and the
// same word far away is another thing that says it, unless it's a lot at once.
const RISES = 2,
  FAR = 120,
  MUCH = 40;
export function strays(a, b, { spot = null, opens = true, swaps = null, follows = false, from = 0 }) {
  const [x, y] = spot ?? [0, -Infinity];
  return movesOf(a, b)
    .map((one) => ({ ...one, box: [one.box[0] + from, ...one.box.slice(1)] }))
    .filter(({ dx, dy, box, spots }) => {
      if (Math.abs(dx + dy) > FAR && spots < MUCH) return false;
      if (swaps && within(box, swaps) && box[1] >= swaps[1] - SLACK) return false;
      if (follows && !dx) return false;
      if (!dx && Math.abs(dy) <= RISES && spot && within(box, [x - FAR, y - 60, 6 * FAR, FAR])) return false;
      // Under what opened, and straight down or up. What was pressed is there still, so it's what's under its own line.
      return !(opens && !dx && box[1] >= y + (Number.isFinite(y) ? SLACK / 2 : 0));
    });
}
export const straySays = ({ does, dx, dy, box: [x, y, w, h] }) =>
  `${does === "back" ? "pressed back, " : ""}what stays goes ${dx ? `${Math.abs(dx)} px to the ${dx > 0 ? "right" : "left"}` : `${Math.abs(dy)} px ${dy > 0 ? "down" : "up"}`} (${w} by ${h} at ${x},${y})`;
