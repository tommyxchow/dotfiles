// Tabular digits, each as wide as the next, for a number that changes in place or sits in a column of them, so nothing
// shifts as it ticks. Herdr can't turn a font's features on, so they come from a second family, the UI font with its own
// tabular digits as the plain ones (fonts/allo-tt/build-allo-tt.py). Its 1 has a foot, which fills the width: a plain 1
// spread out to it leaves a gap, and "16" reads as "1 6". A number inside a sentence draws as plain text instead.

import { h_flex } from "gpui-base";
import { fonts } from "herdr";
import { textEm } from "./lines.js";

export const TABULAR = "Allo TT Tabular";

// A digit's width in it at SemiBold, the widest weight it has, rounded up. At Regular it runs 0.607em.
const FIGURE_EM = 0.63;

export const figureWidth = (size) => size * FIGURE_EM;

// How wide `text` draws through figures(), a little over: its digits by their width, the rest as any text.
export function figuresPx(text, size) {
  const others = String(text).replace(/\d/g, "");
  return Math.ceil((String(text).length - others.length) * figureWidth(size) + textEm(others) * size);
}

// A window open since before the family was installed doesn't have it, and would draw a stand-in font.
// Until it does, a number keeps the font around it. Asked again now and then, since the list of fonts is long.
const AGAIN = 5000;
let has = false, asked = -Infinity;
function installed() {
  if (!has && Date.now() - asked > AGAIN) { asked = Date.now(); has = fonts().includes(TABULAR); }
  return has;
}

// `text` in tabular digits, at `size`. Its weight and color are the ones around it.
export const figures = (text, size) => h_flex().flex_none().text_size(size).when(installed(), (e) => e.font_family(TABULAR)).child(String(text));
