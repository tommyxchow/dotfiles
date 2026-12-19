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
// The line around a text box or a button with words, which have no fill of their own: clear
// enough to find on either theme, where the theme's separator color all but vanishes.
export const edge = (t) => `${t.dim}cc`;
// Every icon, in a button or a row. Even, like every size here: an odd one centers half a pixel
// off, which blurs it at my 4K screen's scale of 1, and 16 outweighs the text beside it.
export const ICON = 14;
// Smaller on purpose: a comment card's buttons are 24px squares, since their row sets the card's
// height, and the marks inside a chip's 14px status slot.
