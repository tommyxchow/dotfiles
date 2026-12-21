import { layout, setShared, settings, shared } from "herdr";
import { SIDEBAR, findNode, railWidth, resizeSidebar } from "./shared/sidebar.js";

// Its width, and folding or hiding it, which the tab bar does too.
export * from "./shared/sidebar.js";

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

// How much Inbox's rows need, which it can be on its way to.
const NEED_PX = "tc.side.inbox.need";
export const tellNeed = (px) => { if (shared(NEED_PX) !== px) setShared(NEED_PX, px); };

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
// Whatever else says, it stops at `room`, what the window has for it. That isn't a drag, so a taller window gives it back.
const OLD_LEAST = 90, OPEN_LEAST = 63;
export const NO_CEILING = 9999;
export const spacesFitKey = (name = shared("layout")) => JSON.stringify(["spaces.fit", name]);
export function fitSpaces(part, need, saved, room = Infinity) {
  const dragged = typeof saved?.set !== "number" || Math.abs(part - saved.set) > 1;
  const cap = dragged || typeof saved?.cap !== "number" ? Math.max(part, OPEN_LEAST) : saved.cap === OLD_LEAST ? NO_CEILING : saved.cap;
  const target = Math.round(Math.min(need, cap, Math.max(room, OPEN_LEAST)));
  return { px: Math.abs(target - part) > 1 ? target : null, save: { cap, set: Math.abs(target - part) > 1 ? target : part } };
}

// What the window has for Spaces once the sidebar's other parts have their heights and Agents its heading, one group's
// and an agent under it, which the least height the layout gives it would cut. Herdr keeps
// a part's height as the window gets shorter, so one taller than this runs past the bottom and takes Agents with it.
// Inbox counts as tall as it ends up, not as it is now, or each one's step would set off the other's: once Spaces is held
// here, half of what's left for Inbox and Agents is no more than Agents gets.
const AGENTS_ROOM = 148;
export function spacesRoom() {
  const tall = globalThis.window?.viewport_size?.().height, { children = [] } = findNode(layout(), SIDEBAR.id) ?? {};
  if (!tall) return Infinity;
  const others = children.reduce((sum, part) => sum + (part.hidden || part.id === "spaces" ? 0 : part.id === "inbox" ? Math.min(shared(NEED_PX) ?? part.size?.px ?? 0, AGENTS_ROOM) : part.size?.px ?? 0), 0);
  return Math.floor(tall / (settings().zoom ?? 1) - others - AGENTS_ROOM);
}

// One folded at an older, narrower width, or dragged under it, gets the width what's in it is drawn for.
export function fitRail() {
  const { hidden, size } = findNode(layout(), SIDEBAR.id) ?? {};
  if (!hidden && size?.px < railWidth()) resizeSidebar(railWidth());
}
