// The sidebar's width, and folding it, for the two mods that do: the sidebar itself (tc-side) and
// the tab bar (tc-tabs), whose button brings back one that Herdr's own key hid. Out of Herdr's sheet-side and sheet-tabs, which
// each have their own copy (Apache License 2.0, herdr-app/LICENSE in the dotfiles repo).

import { layout, run, settings, window } from "herdr";
import { setShared, shared } from "./one-read.js";
import { CELL, DEFAULT_SIDEBAR_WIDTH, FRAME, PAGES_OPEN, TOP_IN, blocksTall, railFor } from "./folded.js";
import { GAP_PX, apart } from "./gaps.js";
import { windowTall } from "./motion.js";
import { tell, wake } from "./tell.js";

export const SIDEBAR = { id: "sidebar" };
export const SIDEBAR_ROOM = "tc.sidebar.room";
// Woken as a press folds or opens it, for the page beside it to be laid out for its new width in the same picture (`widthBeside` in widths.js).
export const SIDEBAR_GOES = "tc.sidebar.goes";
export { DEFAULT_SIDEBAR_WIDTH };
// The least it takes to show the pages' names, all but Analytics', past where their row starts. The tight row gives its words 6px a side, with counts in
// place of icons (page-buttons.js). After macOS's buttons it takes a bit less, since Home isn't over the rows' icons there.
// page-buttons.test.mjs has both follow them.
export const namesRoom = () => (lightsRoom() ? 381 : 388);
// Narrower than this it's a strip of icons.
export const OPENS_AT = 160;
export const expanded = (width) => typeof width === "number" && width >= OPENS_AT;
// On macOS its own close, minimize and expand buttons, 52 wide, with the 16 before them (make-layout.mjs) after them too.
export const railWidth = () => railFor(window()?.platform === "macos");
// layout.resize saves even a width the column can't draw. Keep it within the same bounds as a native drag.
export function boundedWidth(px, sidebar) {
  return Math.max(railWidth(), sidebar?.min ?? 0, Math.min(px, sidebar?.max ?? DEFAULT_SIDEBAR_WIDTH));
}
const chosenWidth = (sidebar) => boundedWidth(sidebar?.size?.px ?? DEFAULT_SIDEBAR_WIDTH, sidebar);
// Only drawing and a drag follow the window. A fold or a temporary resize keeps the chosen width.
export function withinWindow(px, zoom = settings().zoom ?? 1) {
  const wide = globalThis.window?.viewport_size?.().width;
  return wide ? Math.min(px, Math.floor(wide / zoom)) : px;
}
export const sidebarWidth = (sidebar = findNode(layout(), SIDEBAR.id)) =>
  boundedWidth(withinWindow(sidebar?.size?.px ?? DEFAULT_SIDEBAR_WIDTH), sidebar);
// How much of the side panel is in sight. Herdr keeps it as wide as it was even in a window with less room than that beside the sidebar, and what's
// past the window's edge can't be seen or pressed. Undefined while the window's size isn't known.
const PANEL_LEAST = 200; // Less, and nothing in it has room for its words.
export function panelInSight(root = layout()) {
  const wide = globalThis.window?.viewport_size?.().width;
  if (!wide) return undefined;
  const sidebar = findNode(root, SIDEBAR.id),
    margin = findNode(root, "sheet-right-margin"),
    left = !sidebar || sidebar.hidden ? 0 : sidebarWidth(sidebar),
    between = apart() ? GAP_PX + (margin?.size?.px ?? GAP_PX) : 1; // Beside the sidebar and at the window's edge, or the line there.
  return Math.max(PANEL_LEAST, Math.floor(wide / (settings().zoom ?? 1)) - left - between);
}
// How far in from the window's left edge those buttons reach over the layout, with the 12 between two things on the row.
// They're drawn 1 in from where the layout puts them. 0 where they aren't over it, which is on Windows, in full screen and
// under a system title bar. They don't grow with the zoom, so zoomed in they take fewer of a mod's px.
export function lightsRoom(root = layout()) {
  const w = window(),
    at = root?.traffic_lights;
  return w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && at
    ? (at[0] + 1 + 52) / (settings().zoom ?? 1) + 12
    : 0;
}
// With gaps the open sidebar is a panel in the window's frame (frame.js), and this is how wide what's in it is.
export const floats = (narrow) => apart() && !narrow;
// It ends on a whole pixel of the zoomed window. Herdr rounds a filled box out to one and cuts a drawn picture at the fraction, so ending on a
// fraction, the hills were a pixel narrower than the ground under the rings (Tommy, 12/28).
export function insideOf(width, narrow = !expanded(width)) {
  if (!floats(narrow)) return width;
  const zoom = settings().zoom ?? 1;
  return Math.floor((width - FRAME) * zoom + 0.001) / zoom - FRAME;
}
// Where the first button of its top row starts in it: as far from its side as from its top, or after macOS's own buttons.
export const rowStart = () => {
  const lights = lightsRoom();
  return lights ? lights - (apart() ? FRAME : 0) : TOP_IN;
};
// Where the panes start in the window, right under the row of tabs. Herdr says how tall a block is with no gaps, whatever Pane gaps makes of it, so
// `tallOf` works out the sidebar's top row as make-layout.mjs does.
export const panesAt = () => findNode(layout(), "tabs")?.size?.px ?? 46;
const tallOf = ({ id, hidden, size }) =>
  hidden ? 0 : id === "sidebar-top" && apart() ? panesAt() - PAGES_OPEN : (size?.px ?? 0);
// Where one of the sidebar's blocks starts in the window. The lists are under the top row, the pages and a copy's own panels up there (docs/mods.md).
export const listsAt = (sidebar) => startOf(sidebar, "sidebar-lists");
export function startOf(sidebar, block) {
  const children = sidebar?.children ?? [];
  const over = children.slice(
    0,
    Math.max(
      0,
      children.findIndex(({ id }) => id === block),
    ),
  );
  return over.reduce((sum, block) => sum + tallOf(block), 0);
}
export const sidebarWidthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);
// How tall the window is for what stands in the folded sidebar, which on macOS has a button more, under the counts.
export const foldedTall = () => windowTall() - (lightsRoom() > 0 ? CELL : 0);
// The blocks in it that are another height with it folded go in the same go, or for a frame each would be drawn in the other's room.
export function resizeSidebar(request, sidebar = findNode(layout(), SIDEBAR.id), previous = null) {
  const px = boundedWidth(request, sidebar);
  if (px === previous) return px;
  run("layout.resize", { ...SIDEBAR, px });
  fitBlocks(px);
  return px;
}
// It asks only for those that are off, since Herdr keeps their heights.
export function fitBlocks(width, only = null) {
  const root = layout();
  for (const [id, px] of Object.entries(blocksTall(!expanded(width), foldedTall(), apart()))) {
    const now = !only || only.includes(id) ? findNode(root, id)?.size?.px : undefined;
    if (now !== undefined && now !== px) run("layout.resize", { id, px });
  }
}

export function rememberWidth(root, sidebar) {
  if (!sidebar) return;
  // Repair an old saved drag even before the next press.
  const width = chosenWidth(sidebar);
  if (!sidebar.hidden) {
    if (sidebar.size?.px !== undefined && sidebar.size.px !== width) resizeSidebar(width, sidebar);
    if (expanded(width)) return;
  }
  const key = sidebarWidthKey();
  const source = root?.cloned_from?.name;
  const saved = shared(key);
  const inherited = expanded(saved)
    ? saved
    : [sidebar.size?.px, source ? shared(sidebarWidthKey(source)) : null, shared("sidebar.width")].find(expanded);
  if (inherited === undefined) return;
  const next = boundedWidth(inherited, sidebar);
  if (next !== saved) setShared(key, next);
}

export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// When the last press was, which a draw can read before the news of it gets there.
function goes() {
  tell(SIDEBAR_GOES, Date.now(), { quiet: true });
  wake(SIDEBAR_GOES);
}
export function toggleSidebar() {
  const root = layout();
  const sidebar = findNode(root, SIDEBAR.id);
  if (!sidebar) return;
  const width = chosenWidth(sidebar);
  if (sidebar.hidden || !expanded(width)) {
    rememberWidth(root, sidebar);
    const remembered = shared(sidebarWidthKey());
    resizeSidebar(expanded(width) ? width : expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    if (sidebar.hidden) {
      // With the margin that stood in for it (tc-tabs). Both go out together: one resize for the terminals, not two.
      run("layout.show", SIDEBAR);
      run("layout.hide", { id: "sheet-left-margin" });
    }
    goes();
    return;
  }
  setShared(sidebarWidthKey(), width);
  resizeSidebar(railWidth());
  goes();
}
