// The colors a space can have, and what one looks like: the sidebar's mark for it, and the swatches in its menu.

import { layoutOptions } from "herdr";

export const PALETTE = [
  ["ansi6", "Cyan"],
  ["ansi3", "Yellow"],
  ["ansi4", "Blue"],
  ["ansi5", "Magenta"],
  ["ansi2", "Green"],
  ["ansi1", "Red"],
];
export const DEFAULT_COLOR = PALETTE[0][0];
// Theme colors can be too pale under a letter, so where a space's mark has one, color names map to one strong color
// per hue, light and dark alike.
export const STRONG = {
  ansi6: "#1b8a7e",
  ansi3: "#c8653a",
  ansi4: "#3f74d9",
  ansi5: "#7461e0",
  ansi2: "#2f8f55",
  ansi1: "#c24f84",
};
export const lettersOn = () => layoutOptions().space_marks === "letter";
// The color a space shows: the swatches in its menu use the same one.
export const markFill = (t, color) => (lettersOn() && STRONG[color ?? DEFAULT_COLOR]) || colorFill(t, color);
const colorFill = (t, color) =>
  typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : (t[color ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR]);
