// The face of what's said among pixel animals: letters and a frame made of squares, as the animals and their hills are. Only the bubble and the card over
// the sidebar's hills have it (hills-strip.js). Everything else, Home's cards too, is in the app's own font.
//
// Departure Mono is drawn on a grid of 11 to its size, so it's sharp only where 11, or twice that, falls on whole pixels of the screen. The app's own zoom
// is the one thing that can move it off them, so its size goes the other way, to the nearest whole step. A screen with two pixels to each, as a Mac's,
// draws each square as four.

import { div } from "gpui-kit";
import { settings } from "herdr";
import { installedFamily } from "./code-font.js";
import { uiFont } from "./interface-font.js";
import { textPx } from "./lines.js";
import { PIXEL_FONT, TEXT, isDark, mix, tipFill } from "./look.js";
import { onceADraw } from "./one-read.js";

const GRID = 11,
  LETTER = 7; // Of its squares, which every letter is as wide as.
export const PIXEL = 2; // A square of the frame, as large as one of the animals'.

// A window open since before the font was there draws the app's own.
function read() {
  const family = installedFamily(PIXEL_FONT, null);
  if (!family) return { family: uiFont(), size: TEXT, px: (words) => textPx(words, TEXT) };
  const { zoom = 1 } = onceADraw(settings, settings),
    square = Math.max(1, Math.round(zoom)) / zoom;
  return { family, size: GRID * square, px: (words) => Math.ceil([...String(words)].length * LETTER * square) };
}
export const pixelType = () => onceADraw(pixelType, read);

// Its edge is a line that's drawn, as round the animals, where another tooltip's is only a hint. Solid, since its squares lie over each other.
const rimOf = (t) => mix(tipFill(t), t.foreground, isDark(t) ? 0.4 : 0.8);
// The box behind the words: its edge a square thick, with a square out of each corner. It goes first in something `relative`.
export const pixelBox = (t, rim = rimOf(t), fill = tipFill(t)) => [
  div().absolute().left(PIXEL).right(PIXEL).top(0).bottom(0).bg(rim),
  div().absolute().left(0).right(0).top(PIXEL).bottom(PIXEL).bg(rim),
  div().absolute().left(PIXEL).right(PIXEL).top(PIXEL).bottom(PIXEL).bg(fill),
];
// What points from its edge to who speaks, as rows of squares that get shorter: the edge's color goes round the fill. `x` is its middle, and `isUp` where it's at
// the top.
export const PIXEL_TAIL = 3 * PIXEL;
export function pixelTail(t, x, isUp, rim = rimOf(t), fill = tipFill(t)) {
  const row = (out, wide, color) =>
    div()
      .absolute()
      .left(x - wide / 2)
      .w(wide)
      .h(PIXEL)
      .map((el) => (isUp ? el.top(-out) : el.bottom(-out)))
      .bg(color);
  return [
    row(0, 3 * PIXEL, fill),
    ...[5, 3, 1].map((wide, i) => row((i + 1) * PIXEL, wide * PIXEL, rim)),
    ...[3, 1].map((wide, i) => row((i + 1) * PIXEL, wide * PIXEL, fill)),
  ];
}
