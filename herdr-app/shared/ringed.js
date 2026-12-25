// A small round thing with a line around it in another color, like a pin on a picture or a dot over an icon.
//
// Never one element with both a fill and a border in a color far from it. Herdr softens the outer edge of the two together, so the fill shows
// through as a thin broken ring outside the line: a light rim on a dark pin had a dark fringe (2026-12-25). Here the fill ends under the middle
// of the line, which is drawn over it, so only the line is at the edge.

import { div } from "gpui-kit";

// Puts both in `el`, which has a size and a place of its own. `rounds` gives an element its corners, `inset` px in from the edge, so each layer has
// the radius that keeps it even with the one around it.
export function ringed(el, { width, line, fill, rounds }) {
  const layer = (inset) => rounds(div().absolute().top(inset).left(inset).right(inset).bottom(inset), inset);
  return el.child(layer(width / 2).bg(fill)).child(layer(0).border(width).border_color(line));
}
// A dot, as wide as `size`.
export const ringedDot = (el, size, look) =>
  ringed(el.size(size), { ...look, rounds: (e, inset) => e.rounded(size / 2 - inset) });
