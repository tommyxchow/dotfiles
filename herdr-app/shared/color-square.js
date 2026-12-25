// The small square before a color in code (color-spots.js), in Files and Changes.
import { div } from "gpui-kit";

export const SQUARE = 10,
  SQUARE_IN = 2; // How far into its room it stands, off a quote before it.

// The edge keeps one that's as light or dark as the panel in sight.
/** @param {Theme} t */
export const colorSquare = (t, color) =>
  div().flex_none().size(SQUARE).rounded(2).bg(color).border_1().border_color(`${t.foreground}40`);
