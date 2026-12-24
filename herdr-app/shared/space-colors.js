// The colors a space can have, and what one looks like: the sidebar's mark for it, and the swatches in its menu.

export const PALETTE = [
  ["ansi6", "Cyan"],
  ["ansi3", "Yellow"],
  ["ansi4", "Blue"],
  ["ansi5", "Magenta"],
  ["ansi2", "Green"],
  ["ansi1", "Red"],
];
export const DEFAULT_COLOR = PALETTE[0][0];
// The color a space shows: the swatches in its menu use the same one.
export const markFill = (t, color) =>
  typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : (t[color ?? DEFAULT_COLOR] ?? t[DEFAULT_COLOR]);
