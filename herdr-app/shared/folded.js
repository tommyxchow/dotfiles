// How the folded sidebar is laid out: icons, numbers and letters in cells of one size, one under the other, in groups with one gap
// between them and no lines: the pages, the spaces if there are two, and how things stand, which is the Inbox's number or check, how
// many agents are in each state and the reviews. A group that isn't there takes no room at all. No Herdr imports, so
// Node can read it.

import { CUSTOM } from "./custom.js";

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
export const PAGES_TOP = 2,
  PAGES_OPEN = 4;
// The foot: its row with the line over it and the same space on every side, and folded what a cell has at its sides under the last one.
const FOOT_OPEN = 1 + 8 + 28 + 8,
  FOOT_UNDER = 4;
const FOLDED = { pages: PAGES_TOP + stacked(5) + GROUP, "sidebar-footer": stacked(3) + FOOT_UNDER, ...panels(() => 0) },
  OPEN = { pages: PAGES_OPEN, "sidebar-footer": FOOT_OPEN, ...panels(({ height }) => height) };
export const blocksTall = (folded) => (folded ? FOLDED : OPEN);
