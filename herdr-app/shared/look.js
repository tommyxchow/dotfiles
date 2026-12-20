// One set of sizes for our mods, taken from Docs, so a panel, a page and a list read as one
// app. Colors aren't here: every one comes from Herdr's theme. Code is drawn at Herdr's own
// font size, and Docs keeps its larger sizes for headings.

// Names, labels, buttons, counts and details. They differ by color and weight, never by size:
// the panels used to mix 10.5, 11, 12, 12.5 and 13, which read as noise rather than as order.
export const TEXT = 13;
// A list row, a button, a chip and a text box, so they line up wherever they share a line.
// Well over the 24px a target needs, and dense enough for a long file list.
export const ROW = 28;
// A row of controls: 4px above and below them, and the 1px line under it.
export const BAR = ROW + 8 + 1;
// Corners: a control or a row, then a card or anything that floats.
export const RADIUS = 7, CARD_RADIUS = 10;
// An inner corner is the outer one less the gap between them, its border included, so the two curves
// run level. What floats pads its rows and buttons by FLOAT_PAD inside a 1px line.
export const FLOAT_PAD = 4, FLOAT_RADIUS = CARD_RADIUS - FLOAT_PAD - 1;
// The line around a text box or a button with words, which have no fill of their own: clear
// enough to find on either theme, where the theme's separator color all but vanishes.
export const edge = (t) => `${t.dim}cc`;
// Every icon, in a button or a row. Even, like every size here: an odd one centers half a pixel
// off, which blurs it at my 4K screen's scale of 1, and 16 outweighs the text beside it.
export const ICON = 14;
// Smaller on purpose: a comment card's buttons are 24px squares, since their row sets the card's
// height, and the marks inside a chip's 14px status slot.

// From this width a panel keeps its list beside what the list opens, instead of over it or in its
// place: the least that leaves a diff nearly 50 characters a line. A side panel at its usual 830 has it.
export const BESIDE_AT = 780;
// How wide that list is: 280 at 830, the least where a name like "panel.test.mjs" shows whole with the
// start of its folder, growing with the panel to 360, past which a name sits too far from its counts. Even, so nothing in it centers on half a pixel.
export const listColumn = (width) => Math.min(360, 2 * Math.round((280 + (width - 830) / 5) / 2));
// Past this much diff (written px) it shows before and after side by side, so each side keeps about
// 45 characters a line.
export const SIDES_AT = 900;
// Which layout a width picks: the stack, the column, or the column with side by side.
export const layoutAt = (width) => Number(width >= BESIDE_AT) + Number(width - listColumn(width) >= SIDES_AT);
// The width a side panel had when its layout last changed, in Herdr's shared state, so a panel made
// later draws the right layout from its first frame.
export const SIDE_WIDTH = "tc.sideWidth";
