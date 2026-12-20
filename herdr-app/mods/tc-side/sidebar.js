import { layout, layoutOptions, run, setShared, shared, window } from "herdr";

export const SIDEBAR = { id: "sidebar" };
// How much height Inbox and the Agents part split between them, which Inbox takes up to half of. The
// Agents part tells it, as its own height plus what Inbox has in the layout. Their sum stays put
// when Inbox grows, so telling it never makes Inbox ask again, as the agents' height alone did.
const SPLIT_PX = "tc.side.split.px";
export const splitPx = () => shared(SPLIT_PX);
export function tellSplit(agentsPx) {
  const px = Math.round(agentsPx + (findNode(layout(), "inbox")?.size?.px ?? 0));
  // A pixel of give, since sizes come back rounded at a zoom like 110%.
  if (Math.abs(px - (splitPx() ?? 0)) > 1) setShared(SPLIT_PX, px);
}
export const DEFAULT_SIDEBAR_WIDTH = 268;
export const expanded = width => typeof width === "number" && width >= 160;
export const railWidth = () => window()?.platform === "macos" ? 76 : 44;
export const sidebarMode = () => layoutOptions().sidebar_button === "hide" ? "hide" : "rail";
export const sidebarWidthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);
export const resizeSidebar = px => run("layout.resize", { ...SIDEBAR, px });
// A hidden sidebar leaves the sheet at the window's edge, so a margin takes its place.
// Both changes go out together: one resize for the terminals, not two.
const MARGIN = { id: "sheet-left-margin" };
export const hideSidebar = () => { run("layout.hide", SIDEBAR); run("layout.show", MARGIN); };
export const showSidebar = () => { run("layout.show", SIDEBAR); run("layout.hide", MARGIN); };

// Spaces takes the height its rows need and Agents the rest, so a short Spaces list never
// leaves empty room while Agents scrolls. A dragged height is the ceiling: drag it smaller
// and the list scrolls, drag it past the rows and it stops at them. `part` is the Spaces
// part's height now, `need` the height its rows want, and `saved` what the last fit stored:
// `set` the height it gave, `cap` the ceiling. A height it didn't give came from a drag, or
// from the layout's first weighted split, and becomes the new ceiling. Returns the height to
// give, or null to leave it, with what to store.
// A saved ceiling of 90 isn't a drag: the part couldn't go under 90px before 2026-12-19, and
// stopping there was read as one. It counts as no ceiling, so more spaces grow the part again.
// Open, it always has room for most of a row, or a drag up to its heading would look folded.
const OLD_LEAST = 90, OPEN_LEAST = 63;
export const NO_CEILING = 9999;
export const spacesFitKey = (name = shared("layout")) => JSON.stringify(["spaces.fit", name]);
export function fitSpaces(part, need, saved) {
  const dragged = typeof saved?.set !== "number" || Math.abs(part - saved.set) > 1;
  const cap = dragged || typeof saved?.cap !== "number" ? Math.max(part, OPEN_LEAST) : saved.cap === OLD_LEAST ? NO_CEILING : saved.cap;
  const target = Math.round(Math.min(need, cap));
  return { px: Math.abs(target - part) > 1 ? target : null, save: { cap, set: Math.abs(target - part) > 1 ? target : part } };
}

export function rememberWidth(root, sidebar) {
  if (!sidebar || (!sidebar.hidden && expanded(sidebar.size?.px))) return;
  const key = sidebarWidthKey();
  if (expanded(shared(key))) return;
  const source = root?.cloned_from?.name;
  const inherited = [
    sidebar.size?.px,
    source ? shared(sidebarWidthKey(source)) : null,
    shared("sidebar.width"),
  ].find(expanded);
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
