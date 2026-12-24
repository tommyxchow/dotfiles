// A letter or a number in the middle of a box, by its ink. Laid out like any text it ends up as much as a pixel left of
// there: Herdr centers the room a letter takes, which is wider than the letter, and then starts it on a whole pixel,
// always rounding down.

import { div } from "gpui-kit";
import { settings } from "herdr";

// How far into its room the middle of each letter's ink is in the UI font at SemiBold, in em. Bold is within 0.01 of it.
// Measured from the font's outlines, so a change of UI font changes this too, as lines.js says.
const MIDDLE = {
  A: 0.347,
  B: 0.339,
  C: 0.348,
  D: 0.368,
  E: 0.313,
  F: 0.301,
  G: 0.373,
  H: 0.366,
  I: 0.133,
  J: 0.268,
  K: 0.349,
  L: 0.295,
  M: 0.452,
  N: 0.373,
  O: 0.382,
  P: 0.334,
  Q: 0.382,
  R: 0.332,
  S: 0.318,
  T: 0.321,
  U: 0.36,
  V: 0.346,
  W: 0.497,
  X: 0.353,
  Y: 0.329,
  Z: 0.32,
  0: 0.323,
  1: 0.181,
  2: 0.307,
  3: 0.323,
  4: 0.327,
  5: 0.307,
  6: 0.306,
  7: 0.281,
  8: 0.313,
  9: 0.304,
};

// Where `letter` starts so its ink is in the middle of `box`, on the nearest whole pixel of the screen, or null for one
// that isn't measured. `zoom` is the app's own.
export function startOf(letter, box, size, zoom = settings()?.zoom ?? 1) {
  const middle = MIDDLE[letter];
  return middle === undefined ? null : Math.round((box / 2 - middle * size) * zoom) / zoom;
}

// The letter as it goes in a `box` by `box` square that's `relative`. One that isn't measured is centered by its room.
export function centered(letter, box, size) {
  const at = startOf(letter, box, size),
    el = div().absolute().top(0).text_size(size).line_height(`${box}px`).whitespace_nowrap();
  return (at === null ? el.left(0).right(0).text_center() : el.left(at)).child(letter);
}
