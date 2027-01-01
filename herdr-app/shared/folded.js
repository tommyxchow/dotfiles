// How the folded sidebar is laid out: icons, numbers and letters in cells of one size, one under the other, in groups with one gap
// between them and no lines: the pages, the spaces if there are two, and how things stand, which is the Inbox's number or check, how
// many agents are in each state and the sections under them. A group that isn't there takes no room at all. No Herdr imports, so
// Node can read it.

import { CUSTOM } from "./custom.js";

// How wide the sidebar starts, and what a double click on its edge gives: as wide as Herdr lets it be, since Tommy keeps it there
// and in Herdr's own 268 the pages' names turn into icons (12/24).
export const DEFAULT_SIDEBAR_WIDTH = 480;
export const railFor = (mac) => (mac ? 84 : 48);
export const CELL = 32,
  GLYPH = 16,
  BETWEEN = 1,
  GROUP = 18;
// What's left around the panels, with Pane gaps on.
export const FRAME = 8;
// The corner of what stands in the frame, on all four sides: the sidebar's panel, each pane and what's laid over one. It's the roundest Herdr makes a pane, so all
// are one kind, and what's inside one of them gives way to it.
export const ROUND = 13;
// What stands at a side of a panel or a page has its ink this far in from that side, and after an icon the words start this far in (ink.js).
export const LINE = 16,
  WORDS = 36;
// How tall the row over a page is, and the strip over each pane of a split, so all of them are on one line with the sidebar's first heading (parts.js,
// `FIRST_TOP`).
export const PANE_STRIP = 32;
// How tall a cell is with a number under its icon, which stands as the ones under the foot's rings do.
export const COUNT_CELL = 40;
// Under the Inbox's cell, whose number is in it. So it's a step of the counts away from the first of them, as they're one group.
export const UNDER_INBOX = COUNT_CELL - CELL + BETWEEN;
// How long the pointer rests on anything in the strip before it says what it is, by a tooltip or by its list. Sooner than elsewhere, since an
// icon here has no words beside it.
export const PEEK_MS = 200;
export const stacked = (cells) => cells * CELL + (cells - 1) * BETWEEN;

// The blocks of the sidebar that are another height with it folded, by their ids in the layout: the pages, which are in the top
// row when it's open, and search over them, then the foot's three, which are side by side when it's open.
// A panel of a copy's own (docs/mods.md, "Customizing") has a block over or under the lists, and none of it shows folded, where
// it would be an icon's width.
export const panelId = ({ mod }) => `panel-${mod}`;
const panels = (tall) => Object.fromEntries(CUSTOM.panels.map((panel) => [panelId(panel), tall(panel)]));
// Open, there's nothing in the pages' part, and this is as thin as Herdr makes one. The top row is as much less tall than the row of
// tabs, so the Inbox starts level with the top edge of the pane beside it (make-layout.mjs).
export const PAGES_TOP = 3,
  PAGES_OPEN = 1;
// How tall the first row of a sheet is with gaps, the page names' in the sidebar and the tabs' in the page, and how far a button in it is from the
// sheet's top, and the first one from its side: what's left of the row over a button of `ROW` in look.js, which a layout can't read.
export const TOP_ROW = 38,
  TOP_IN = (TOP_ROW - 28) / 2;
// The foot: one row, `FOOT_IN` from the panel's bottom and its buttons `FOOT_SIDE` from its sides, which puts the icons in them on the lines of the lists
// over it (ink.js). Folded it has under the last one what a cell has at its sides.
export const FOOT_IN = 10,
  FOOT_SIDE = 9,
  FOOT_TOP = 4,
  FOOT_OPEN = FOOT_TOP + 28 + FOOT_IN; // `ROW` in look.js, which a layout can't read.
export const FOOT_UNDER = 4;
// The five pages, with search over them. In a window with no room for all of it at that height their cells are the first to get shorter, so with
// the fifth page the rings are still there in each window they were in with four.
const SHORT_CELL = 26,
  pagesTall = (cell) => PAGES_TOP + 6 * (cell + BETWEEN) - BETWEEN + GROUP,
  foot = (rings) => rings + BETWEEN + stacked(2) + FOOT_UNDER;
// A ring with its number under it, which is taller than a cell.
export const RING_CELL = 46;
// Folded, the foot has all three of its rings down to a window where what says how things stand, over it, still fits five rows as
// close as ones in a list, with the Inbox's cell and one space. In a shorter one a single ring stands for all three. It goes by the window
// and not by how much of that there is, or the rings would come and go.
const ROW_TOP = 45,
  CLOSE = 24,
  RINGS = 3 * RING_CELL + 2 * BETWEEN;
export const LETTERS_LEAST = CELL + 2 * GROUP;
const fits = (window, cell) =>
  window >= ROW_TOP + pagesTall(cell) + CELL + BETWEEN + LETTERS_LEAST + 5 * CLOSE + foot(RINGS);
export const pageCell = (window) => (fits(window, CELL) ? CELL : SHORT_CELL);
export const ringsFit = (window) => fits(window, SHORT_CELL);
const FOLDED = { pages: pagesTall(CELL), "sidebar-footer": foot(RINGS), ...panels(() => 0) },
  CLOSER = { ...FOLDED, pages: pagesTall(SHORT_CELL) },
  SHORT = { ...CLOSER, "sidebar-footer": foot(CELL) },
  OPEN = { pages: PAGES_OPEN, "sidebar-footer": FOOT_OPEN, ...panels(({ height }) => height) };
const FLOATING = { ...OPEN, "sidebar-footer": FOOT_OPEN + FRAME };
// `window` is how tall the window is, which the pages and the foot mind.
// With gaps the open sidebar is a panel in the window's frame (frame.js), and what's left under it is the foot's.
export const blocksTall = (folded, window = Infinity, gaps = false) => {
  if (!folded) return gaps ? FLOATING : OPEN;
  return !ringsFit(window) ? SHORT : pageCell(window) < CELL ? CLOSER : FOLDED;
};
