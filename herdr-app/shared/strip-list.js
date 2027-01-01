// The list the folded sidebar opens beside one of its page buttons. Activity has a page and a section in the sidebar, and folded both were a
// clock. The page's button is the one that stays (page-buttons.js, drawn by tc-docs), and pointing at it opens the section's list, which
// tc-side draws (rail.js). Both run in the one engine all our panels share, so the button gets that list's own cards to follow the pointer with.

import { wake } from "./tell.js";

// By page: { cards, id }, while the sidebar is folded and the section has something in it.
const lists = (globalThis.tcStripLists ??= new Map());
// What the buttons' view hears, to draw the one that's lit.
export const STRIP_LISTS = "tc.strip.lists";

export const listOf = (page) => lists.get(page) ?? null;
// `list` is null while there's none. The buttons are drawn again only when that changes.
export function putList(page, list) {
  if (lists.get(page)?.cards === list?.cards) return;
  if (list) lists.set(page, list);
  else lists.delete(page);
  wake(STRIP_LISTS);
}
