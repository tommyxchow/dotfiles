// How the folded sidebar is laid out: icons, numbers and letters in cells of one size, one under the other, in groups with one gap
// between them and no lines: the pages, the spaces if there are two, and how things stand, which is the Inbox's number or check, how
// many agents are in each state and the reviews. A group that isn't there takes no room at all. No Herdr imports, so
// Node can read it.

import { CUSTOM } from "./custom.js";

// How wide the sidebar starts, and what a double click on its edge gives: as wide as Herdr lets it be, since Tommy keeps it there
// and in Herdr's own 268 the pages' names turn into icons (12/24).
export const DEFAULT_SIDEBAR_WIDTH = 480;
export const CELL = 32,
  GLYPH = 16,
  BETWEEN = 1,
  GROUP = 18;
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
// The foot: a pixel, its row with the same space on every side, and folded what a cell has at its sides under the last one.
const FOOT_OPEN = 1 + 8 + 28 + 8;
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
// `window` is how tall the window is, which the pages and the foot mind.
export const blocksTall = (folded, window = Infinity) =>
  !folded ? OPEN : !ringsFit(window) ? SHORT : pageCell(window) < CELL ? CLOSER : FOLDED;
