// How the folded sidebar is laid out: icons, numbers and letters in cells of one size, one under the other, in groups with one gap
// between them and no lines. A group has the gap under it, so one that isn't there takes no room at all. No Herdr imports, so
// Node can read it.

import { CUSTOM } from "./custom.js";

export const CELL = 32,
  GLYPH = 16,
  BETWEEN = 1,
  GROUP = 12;
export const stacked = (cells) => cells * CELL + (cells - 1) * BETWEEN;

// The blocks of the sidebar that are another height with it folded, by their ids in the layout: the pages, which are in the top
// row when it's open, and search over them, then the foot's two icons, which are side by side when it's open.
// A panel of a copy's own (docs/mods.md, "Customizing") has a block over or under the lists, and none of it shows folded, where
// it would be an icon's width.
export const panelId = ({ mod }) => `panel-${mod}`;
const panels = (tall) => Object.fromEntries(CUSTOM.panels.map((panel) => [panelId(panel), tall(panel)]));
export const PAGES_TOP = 2,
  PAGES_OPEN = 4;
const FOLDED = { pages: PAGES_TOP + stacked(5) + GROUP, "sidebar-footer": stacked(2), ...panels(() => 0) },
  OPEN = { pages: PAGES_OPEN, "sidebar-footer": 32, ...panels(({ height }) => height) };
export const blocksTall = (folded) => (folded ? FOLDED : OPEN);
