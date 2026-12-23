// How the folded sidebar is laid out: icons, numbers and letters in cells of one size, one under the other, in groups with one gap
// between them and no lines. A group has the gap under it, so one that isn't there takes no room at all. No Herdr imports, so
// Node can read it.

export const CELL = 32, GLYPH = 16, BETWEEN = 1, GROUP = 12;
export const stacked = (cells) => cells * CELL + (cells - 1) * BETWEEN;

// The blocks of the sidebar that are another height with it folded, by their ids in the layout: the pages, which are in the top
// row when it's open, and search over them, then the foot's two icons, which are side by side when it's open.
export const PAGES_TOP = 2, PAGES_OPEN = 4;
const FOLDED = { pages: PAGES_TOP + stacked(5) + GROUP, "sidebar-footer": stacked(2) }, OPEN = { pages: PAGES_OPEN, "sidebar-footer": 32 };
export const blocksTall = (folded) => (folded ? FOLDED : OPEN);
