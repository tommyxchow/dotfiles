// The sidebar's width, and folding or hiding it, for the two mods that do either: the sidebar itself (tc-side) and
// the tab bar (tc-tabs), whose button brings a hidden one back. Out of Herdr's sheet-side and sheet-tabs, which
// each have their own copy (Apache License 2.0, herdr-app/LICENSE in the dotfiles repo).

import { layout, layoutOptions, run, setShared, settings, shared, window } from "herdr";
import { blocksTall } from "./folded.js";

export const SIDEBAR = { id: "sidebar" };
export const DEFAULT_SIDEBAR_WIDTH = 268;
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
export const sidebarMode = () => (layoutOptions().sidebar_button === "hide" ? "hide" : "rail");
export const sidebarWidthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);
// The blocks in it that are another height with it folded go in the same go, or for a frame each would be drawn in the other's room.
export function resizeSidebar(px) {
  run("layout.resize", { ...SIDEBAR, px });
  fitBlocks(px);
}
// It asks only for those that are off, since Herdr keeps their heights.
export function fitBlocks(width, only = null) {
  const root = layout();
  for (const [id, px] of Object.entries(blocksTall(!expanded(width)))) {
    const now = !only || only.includes(id) ? findNode(root, id)?.size?.px : undefined;
    if (now !== undefined && now !== px) run("layout.resize", { id, px });
  }
}
// A hidden sidebar leaves the sheet at the window's edge, so a margin takes its place.
// Both changes go out together: one resize for the terminals, not two.
const MARGIN = { id: "sheet-left-margin" };
export const hideSidebar = () => {
  run("layout.hide", SIDEBAR);
  run("layout.show", MARGIN);
};
export const showSidebar = () => {
  run("layout.show", SIDEBAR);
  run("layout.hide", MARGIN);
};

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
    if (sidebar.hidden) showSidebar();
    return;
  }
  setShared(sidebarWidthKey(), width);
  if (sidebarMode() === "hide") hideSidebar();
  else resizeSidebar(railWidth());
}
