// Tabular digits, each as wide as the next, for a number that changes in place or sits in a column of them, so nothing
// shifts as it ticks. Herdr can't turn a font's features on, so they come from a second family, the UI font with its own
// tabular digits as the plain ones (fonts/allo-tt/build-allo-tt.py). Its 1 has a foot, which fills the width: a plain 1
// spread out to it leaves a gap, and "16" reads as "1 6". A number inside a sentence draws as plain text instead.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { fonts } from "herdr";
import { textEm, widths } from "./lines.js";
import { UI_FONT } from "./look.js";
import { uiFont } from "./interface-font.js";

export const TABULAR = `${UI_FONT} Tabular`;

export const figureWidth = (size) => size * widths.digitEm;

// How wide `text` draws through figures(), a little over: its digits by their width, the rest as any text.
export function figuresPx(text, size) {
  const others = String(text).replace(/\d/g, "");
  return Math.ceil((String(text).length - others.length) * figureWidth(size) + textEm(others) * size);
}

// A window open since before the family was installed doesn't have it, and would draw a stand-in font.
// Until it does, a number keeps the font around it. Asked again now and then, since the list of fonts is long.
const AGAIN = 5000;
let has = false,
  asked = -Infinity;
function installed() {
  if (!has && Date.now() - asked > AGAIN) {
    asked = Date.now();
    has = fonts().includes(TABULAR);
  }
  return has;
}

// How wide one digit of `figures` stands, to the tenth of a pixel, for digits drawn one by one. Our own font's get wider with their weight, and
// Herdr rounds the width of each text up to a whole pixel, so neither asking it nor one number for all would do.
const REGULAR_EM = 0.607,
  STRONG_EM = 0.629;
export const digitPx = (size, strong) =>
  uiFont() === UI_FONT && installed() ? size * (strong ? STRONG_EM : REGULAR_EM) : figureWidth(size);

// `text` in tabular digits, at `size`. Its weight and color are the ones around it.
export function figures(text, size) {
  const family = uiFont();
  const row = h_flex()
    .flex_none()
    .text_size(size)
    .font_family(family === UI_FONT && installed() ? TABULAR : family);
  if (!widths.proportionalDigits || family === UI_FONT) return row.child(String(text));
  // Herdr has no switch for tabular numbers. Keep punctuation at its own width.
  return row.children(
    String(text)
      .split(/(\d)/)
      .filter(Boolean)
      .map((part) =>
        /\d/.test(part) ? div().flex_none().w(figureWidth(size)).text_center().child(part) : div().child(part),
      ),
  );
}

// Changed lines as every row and card has them, "+16" in green and "−4" in red: a count and its color are read faster
// than a sentence. Either can be missing. The two are one pair with one gap, so where they stand under each other each pair ends on the same line
// and a short number is as near its other half as a long one (Tommy, 12/31).
const PAIR_GAP = 5;
export const lineCountsPx = ({ added, removed }, size) =>
  Math.max(
    0,
    [added, removed].filter(Boolean).reduce((px, one) => px + PAIR_GAP + figuresPx(one, size), -PAIR_GAP),
  );
export const lineCounts = (t, { added, removed }, size) =>
  h_flex()
    .flex_none()
    .gap(PAIR_GAP)
    .children(
      [
        added && div().text_color(t.added_words).child(figures(added, size)),
        removed && div().text_color(t.removed).child(figures(removed, size)),
      ].filter(Boolean),
    );
