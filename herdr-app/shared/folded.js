// How the folded sidebar is laid out: icons, numbers and letters in cells of one size, one under the other, in groups with one gap
// between them and no lines: the pages, the spaces if there are two, and how things stand, which is the Inbox's number or check, how
// many agents are in each state and the sections under them. A group that isn't there takes no room at all. No Herdr imports, so
// Node can read it.

import { CUSTOM } from "./custom.js";

// How wide the sidebar starts, and what a double click on its edge gives: as wide as Herdr lets it be, since Tommy keeps it there
// and in Herdr's own 268 the names of Home, Agents, Docs and Activity turn into icons (12/24).
export const DEFAULT_SIDEBAR_WIDTH = 480;
export const CELL = 32,
  GLYPH = 16,
  BETWEEN = 1,
  GROUP = 18;
// What's left around the panels, with Pane gaps on.
export const FRAME = 8;
// The corner of what stands in the frame: the sidebar's panel, each pane and what's laid over one. It's the roundest Herdr makes a pane, so all are one kind.
export const ROUND = 13;
// How tall the strip over each pane of a split is there. Its words are on one line with the sidebar's first heading (parts.js, `FIRST_TOP`).
export const PANE_STRIP = 40;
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
const PAGES = PAGES_TOP + stacked(5) + GROUP,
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
export const ringsFit = (window) =>
  window >= ROW_TOP + PAGES + CELL + BETWEEN + LETTERS_LEAST + 5 * CLOSE + foot(RINGS);
const FOLDED = { pages: PAGES, "sidebar-footer": foot(RINGS), ...panels(() => 0) },
  SHORT = { ...FOLDED, "sidebar-footer": foot(CELL) },
  OPEN = { pages: PAGES_OPEN, "sidebar-footer": FOOT_OPEN, ...panels(({ height }) => height) };
const FLOATING = { ...OPEN, "sidebar-footer": FOOT_OPEN + FRAME };
// `window` is how tall the window is, which only the foot minds.
// With gaps the open sidebar is a panel in the window's frame (frame.js), and what's left under it is the foot's.
export const blocksTall = (folded, window = Infinity, gaps = false) =>
  folded ? (ringsFit(window) ? FOLDED : SHORT) : gaps ? FLOATING : OPEN;
