// The sidebar's width, and folding it, for the two mods that do: the sidebar itself (tc-side) and
// the tab bar (tc-tabs), whose button brings back one that Herdr's own key hid. Out of Herdr's sheet-side and sheet-tabs, which
// each have their own copy (Apache License 2.0, herdr-app/LICENSE in the dotfiles repo).

import { layout, run, settings, shared, window } from "herdr";
import { setShared } from "./one-read.js";
import { CELL, DEFAULT_SIDEBAR_WIDTH, blocksTall } from "./folded.js";
import { windowTall } from "./motion.js";

export const SIDEBAR = { id: "sidebar" };
export { DEFAULT_SIDEBAR_WIDTH };
// The least it takes to show the names of the four pages, past where their row starts. page-buttons.test.mjs has it follow them.
export const NAMES_ROOM = 377;
// Narrower than this it's a strip of icons.
export const OPENS_AT = 160;
export const expanded = (width) => typeof width === "number" && width >= OPENS_AT;
// On macOS its own close, minimize and expand buttons, 52 wide, with the 16 before them (make-layout.mjs) after them too.
export const railWidth = () => (window()?.platform === "macos" ? 84 : 48);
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
export const sidebarWidthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);
// How tall the window is for what stands in the folded sidebar, which on macOS has a button more, under the counts.
export const foldedTall = () => windowTall() - (lightsRoom() > 0 ? CELL : 0);
// The blocks in it that are another height with it folded go in the same go, or for a frame each would be drawn in the other's room.
export function resizeSidebar(px) {
  run("layout.resize", { ...SIDEBAR, px });
  fitBlocks(px);
}
// It asks only for those that are off, since Herdr keeps their heights.
export function fitBlocks(width, only = null) {
  const root = layout();
  for (const [id, px] of Object.entries(blocksTall(!expanded(width), foldedTall()))) {
    const now = !only || only.includes(id) ? findNode(root, id)?.size?.px : undefined;
    if (now !== undefined && now !== px) run("layout.resize", { id, px });
  }
}

export function rememberWidth(root, sidebar) {
  if (!sidebar || (!sidebar.hidden && expanded(sidebar.size?.px))) return;
  const key = sidebarWidthKey();
  if (expanded(shared(key))) return;
  const source = root?.cloned_from?.name;
  const inherited = [sidebar.size?.px, source ? shared(sidebarWidthKey(source)) : null, shared("sidebar.width")].find(
    expanded,
  );
  if (inherited !== undefined) setShared(key, inherited);
}

export function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function toggleSidebar() {
  const root = layout();
  const sidebar = findNode(root, SIDEBAR.id);
  if (!sidebar) return;
  const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
  if (sidebar.hidden || !expanded(width)) {
    rememberWidth(root, sidebar);
    const remembered = shared(sidebarWidthKey());
    resizeSidebar(expanded(width) ? width : expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    if (sidebar.hidden) {
      // With the margin that stood in for it (tc-tabs). Both go out together: one resize for the terminals, not two.
      run("layout.show", SIDEBAR);
      run("layout.hide", { id: "sheet-left-margin" });
    }
    return;
  }
  setShared(sidebarWidthKey(), width);
  resizeSidebar(railWidth());
}
