// Tabular figures for numbers that change in place, like an age, a percentage or a count.
// The kit has no font-feature setting (no tnum), and the UI font's digits are proportional
// (at 13px a 1 advances about 5px and a 4 about 8), so a number's digits shift as it
// ticks. Each digit gets a box as wide as the widest digit, centered in it, and the other
// characters draw as they are, so "11" and "88" take the same width.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { textEm } from "./lines.js";

// The widest digit's advance in the UI font, rounded up: Allo's 4 runs 0.631em at Regular and
// 0.651em at SemiBold.
const FIGURE_EM = 0.66;

export const figureWidth = (size) => size * FIGURE_EM;

// How wide `text` draws through figures(): its digits exactly, the rest as any text.
export function figuresPx(text, size) {
  const others = String(text).replace(/\d/g, "");
  return Math.ceil((String(text).length - others.length) * figureWidth(size) + textEm(others) * size);
}

// `text` drawn with each digit in a fixed box; `size` is the text size it draws at, which
// the caller still sets on an element around it.
export function figures(text, size) {
  const parts = String(text).match(/\d|\D+/g) ?? [];
  const width = figureWidth(size);
  return h_flex().flex_none().children(parts.map((part) => /\d/.test(part)
    ? div().w(width).flex_none().flex().justify_center().child(part)
    : div().flex_none().child(part)));
}
