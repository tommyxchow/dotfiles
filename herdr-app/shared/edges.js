// A double click on an edge you can drag puts it back: the sidebar and the side panel to the width they start with, and the panes
// of that split to equal shares. Herdr does nothing with one, and tells a mod of no press on its own edges, but the row of tabs hears
// each press and release in the window as it goes by (tc-tabs), so nothing lies over an edge and a drag is Herdr's as before. Nobody
// listens to the pointer's moves here.
//
// Each strip over a pane says where it is at the second release (tc-pane), since Herdr tells no mod how a tab is split. What the
// split is follows from those. `pane.resize` then moves each border by what it's off, as a drag would.

import { layout, panes, run, settings } from "herdr";
import { FRAME } from "./folded.js";
import { GAP_PX, apart } from "./gaps.js";
import { NEXT, windowTall } from "./motion.js";
import {
  DEFAULT_SIDEBAR_WIDTH,
  OPENS_AT,
  SIDEBAR,
  expanded,
  findNode,
  namesRoom,
  resizeSidebar,
  rowStart,
} from "./sidebar.js";
import { onPc } from "./where.js";

// As in Herdr's main layout.
export const DEFAULT_PANEL_WIDTH = 368;
// How far from an edge's middle Herdr takes a press for a drag of it (measured 2026-12-24).
export const HERDRS_REACH = 3;
// A double click takes all of the gap, and this much past it into the sidebar or a terminal. That's what a terminal keeps free around its
// words and a strip over its buttons. A file or a doc goes on up to its pane's end, so there it's only the gap.
export const PAST = 6;
// How far a hand moves in a double click, from one press to the next and while it's down. Further is a drag.
export const SHAKES = 6;
// As long as Windows gives the second press.
const TWICE_MS = 500;
// Two sides that lie this close are one line.
const SAME = 1.5;
// Herdr works out a resize from the panes as last drawn, so the next border waits until this one's move has been.
const DRAWN_MS = 2 * NEXT;
const STATUS_MS = 2000;
// Each pane has a line of this much around it, which its strip is inside of.
const LINE = 1;

const near = (at, edge, reach) => at - edge >= -reach && at - edge < reach;
const moved = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Which press of a double click one is. Herdr counts a second one only where the first was to within 2 to 4px, and a hand on a thin edge
// is off by more.
export class Presses {
  // 1 for a first, 2 for a second, and more for the ones after.
  count({ button = "left", position, click_count = 1 }) {
    const { last } = this,
      now = Date.now(),
      again = last?.button === button && now - last.at < TWICE_MS && moved(position, last.position) <= SHAKES,
      // Herdr can call the third press a second one, where it took the second for a first.
      count = again ? Math.max(click_count, last.count + 1) : click_count;
    this.first = count > 1 && last ? last.position : position;
    this.last = { button, position, at: now, count };
    return count;
  }
}

// ---- which split an edge is of

const side = (panes, from, to) => ({
  from: Math.min(...panes.map((pane) => pane[from])),
  to: Math.max(...panes.map((pane) => pane[to])),
});
// The panes in groups that a straight line through all of them keeps apart, along x or y.
function apartBy(panes, [from, to]) {
  const groups = [];
  for (const pane of panes.toSorted((a, b) => a[from] - b[from])) {
    const last = groups.at(-1);
    if (last && pane[from] < side(last, from, to).to - SAME) last.push(pane);
    else groups.push([pane]);
  }
  return groups;
}
/** @type {[string, string]} */
const X = ["left", "right"],
  /** @type {[string, string]} */
  Y = ["top", "bottom"];

// The split whose edge is at `spot`, as its groups in order, or null. `along` is X for an edge between two panes side by side.
// Where lines cross all the way through, the same picture can be a row of columns or a column of rows. Two by two both come to the
// same, and with more it's left alone, since moving the wrong one's borders would mix up the tab.
function splitAt(panes, spot, along, reach) {
  if (panes.length < 2) return null;
  const across = along === X ? Y : X,
    groups = apartBy(panes, along),
    others = apartBy(panes, across),
    at = along === X ? spot.x : spot.y,
    beside = along === X ? spot.y : spot.x;
  const inside = (list, sides, where) =>
    list.find((group) => {
      const { from, to } = side(group, ...sides);
      return where >= from && where <= to;
    });
  if (others.length > 1) {
    if (groups.length > 2) return null;
    return splitAt(inside(others, across, beside) ?? [], spot, along, reach);
  }
  if (groups.length < 2) return null;
  const edge = groups.findIndex(
    (group, i) => i > 0 && near(at, (side(groups[i - 1], ...along).to + side(group, ...along).from) / 2, reach),
  );
  if (edge < 0) return splitAt(inside(groups, along, at) ?? [], spot, along, reach);
  const unclear = groups.some((group, i) => i > 0 && apartBy([...groups[i - 1], ...group], across).length > 1);
  return groups.length > 2 && unclear ? null : groups;
}

// What puts a split's groups at equal shares, as commands, or none where they are. A border is moved through a pane as wide as its
// group, since one in a split of its own would move a border in there.
function evened(groups, along) {
  const sizes = groups.map((group) => side(group, ...along)),
    share = sizes.reduce((sum, { from, to }) => sum + to - from, 0) / groups.length,
    full = (i) =>
      groups[i].find(
        (pane) => Math.abs(pane[along[0]] - sizes[i].from) < SAME && Math.abs(pane[along[1]] - sizes[i].to) < SAME,
      );
  const [back, on] = along === X ? ["left", "right"] : ["up", "down"];
  let off = 0;
  const further = [],
    nearer = [];
  for (let i = 0; i < groups.length - 1; i++) {
    off += share - (sizes[i].to - sizes[i].from);
    const before = full(i),
      after = full(i + 1);
    if (!before && !after) return [];
    if (Math.abs(off) < 1) continue;
    const move = before ? { direction: on, pane: before.id, px: off } : { direction: back, pane: after.id, px: -off };
    if (off > 0) further.unshift(move);
    else nearer.push(move);
  }
  return [...further, ...nearer]; // An order in which no border passes the next one on its way.
}

// The strips' boxes as whole panes. A pane ends where the one under it begins, and the lowest at `bottom`.
export function panesOf(strips, gap, bottom) {
  const tops = strips.map(({ id, box }) => ({
    id,
    left: box.x - LINE,
    right: box.x + box.width + LINE,
    top: box.y - LINE,
  }));
  return tops.map((pane) => {
    const under = tops.filter(
      (one) => one.top > pane.top + SAME && one.left < pane.right - SAME && one.right > pane.left + SAME,
    );
    return { ...pane, bottom: under.length ? Math.min(...under.map(({ top }) => top)) - gap : bottom };
  });
}

// The commands that even out the split whose edge is within `reach` of `spot`.
export function evenOut(spot, strips, { gap, bottom, reach = HERDRS_REACH }) {
  const panes = panesOf(strips, gap, bottom);
  // A border's height or width goes on past the panes, through the sidebar and the side panel.
  const over = [
    [X, spot.x],
    [Y, spot.y],
  ].every(([sides, at]) => {
    const { from, to } = side(panes, ...sides);
    return at >= from && at <= to;
  });
  if (!over) return [];
  for (const along of [X, Y]) {
    const groups = splitAt(panes, spot, along, reach);
    if (groups) return evened(groups, along);
  }
  return [];
}

// ---- hearing the double click

// Shared by the panels, which each have a copy of this file but run in one engine.
const heard = (globalThis.tcEdges ??= { at: null, strips: [], card: false });
heard.presses ??= new Presses();

// A press anywhere outside the row of tabs. A third in a row leaves the second's work alone.
export function edgePressed(e) {
  const count = heard.presses.count(e);
  heard.twice = count === 2;
  if (count > 2) return;
  if (count === 1) heard.card = false;
  heard.at = e.button === "left" && count === 2 && !heard.card ? e.position : null;
  heard.first = heard.presses.first;
  heard.strips = [];
}
// The same press, once what's under the pointer has it: a card of ours that lies over an edge. The first of two
// can close it, and the second then lands on what was behind.
export const onCard = () => {
  heard.card = true;
  heard.at = null;
};
// A strip over a pane, at the release.
export function stripSays(id, { bounds }) {
  if (heard.twice && heard.at && bounds) heard.strips.push({ id, box: bounds });
}
// And at each press outside it, for a tab that's dragged off the row (beside.js). It's one box a pane, whichever was said last.
export const stripAt = (id, { bounds }) => {
  if (bounds) (heard.boxes ??= new Map()).set(id, bounds);
};
// When a strip was last drawn, for the preview of a tab that was dropped, which stands until its real pane does (beside.js).
export const stripUp = (id) => (heard.drawn ??= new Map()).set(id, Date.now());
export const isUpSince = (id, since) => (heard.drawn?.get(id) ?? 0) >= since;
export const stripsOf = (panes) => {
  for (const id of heard.boxes?.keys() ?? []) if (!panes.includes(id)) heard.boxes.delete(id);
  return [...(heard.boxes ?? [])].map(([id, box]) => ({ id, box }));
};
// The release itself, heard by the row of tabs, whose left end is the sidebar's edge. The strips hear it in the same moment.
/** @param {import("gpui-kit").MouseButtonEvent} event */
export function edgeReleased({ position, bounds }, cx) {
  const { at, first, strips, twice } = heard;
  if (!twice || !at || !bounds) return;
  // The second press of the two can be a drag, which stays where it was let go.
  if (moved(position, at) > SHAKES) return;
  const goesOn = () => heard.strips === strips; // Until the next press, which can be a drag.
  cx.timer.after(1, (cx) => {
    const reset = resetAt([at, first], bounds, strips, goesOn);
    if (!reset) return;
    cx.spawn(async (cx) => {
      if (!(await isCovered()) && goesOn()) reset(cx);
    });
  });
}

// Whether a dialog, a window or a menu is open over the panes. A press in one reaches the edge behind it too, and only Herdr's own
// program says what's open, so it's asked once a double click is on an edge. With no answer the edge goes back.
// A notice's card is small and says itself when it's pressed (`onCard`).
async function isCovered() {
  try {
    const { code, stdout } = await onPc("herdr-app", ["status"], { timeout: STATUS_MS });
    return code === 0 && JSON.parse(stdout).overlays.some((name) => name !== "tc-notice");
  } catch {
    return false;
  }
}

// What the terminal keeps: 80 columns, each about 0.64em, with the 6 before and after them.
const COLUMNS = 80,
  COLUMN_EM = 0.64,
  AROUND = 12;
// What a narrow window's sidebar goes back to when that leaves the terminal less than those, while it's at most half the window. The names of
// the five pages need 90 more, and there the terminal needs that room more than icons need their words.
const STILL = 386;
// The width the sidebar goes back to in a window `wide`. Too narrow for all of it, it leaves the terminal its columns, but goes no
// narrower than STILL. A side panel counts for what it starts with, or
// one dragged wide would have the same double click give another width.
export function sidebarStart(wide, panel) {
  const { font_size = 14, terminal_cell_width = 1 } = settings(),
    beside =
      wide - Math.min(panel, DEFAULT_PANEL_WIDTH) - COLUMNS * COLUMN_EM * font_size * terminal_cell_width - AROUND,
    names = Math.ceil(namesRoom() + rowStart() + (apart() ? 2 * FRAME : 0)); // macOS's buttons don't grow with the zoom, so theirs is a fraction.
  return Math.floor(Math.max(OPENS_AT, Math.min(DEFAULT_SIDEBAR_WIDTH, Math.max(beside, Math.min(names, wide / 2)))));
}

// A tab that isn't split can have no strip to say where its pane is, and then it's the one you're in.
function inTerminal({ x, y }, boxes) {
  const box = boxes.find(({ left, right, top, bottom }) => x >= left && x <= right && y >= top && y <= bottom);
  return Boolean(panes().find((pane) => (boxes.length ? pane.pane === box?.id : pane.focused))?.terminal);
}

// What puts the edge at one of the two `spots` back, or null where there's none. One whose gap you're in comes before one you're only near.
function resetAt(spots, row, strips, goesOn) {
  // The row of tabs and the sidebar's top, where a double click is the title bar's.
  const below = spots.filter(({ y }) => y >= row.y + row.height);
  for (const past of [0, PAST])
    for (const spot of below.length === spots.length ? below : []) {
      const reset = backAt(spot, past, row, strips, goesOn);
      if (reset) return reset;
    }
  return null;
}
function backAt(spot, past, row, strips, goesOn) {
  const root = layout(),
    zoom = settings().zoom ?? 1,
    gaps = apart(),
    gap = (gaps ? GAP_PX : 1) * zoom,
    margin = (id) => (gaps ? (findNode(root, id)?.size?.px ?? 0) * zoom : 0),
    sidebar = findNode(root, SIDEBAR.id),
    panel = findNode(root, "panel"),
    bottom = windowTall() * zoom - margin("work-bottom"),
    reach = (gap) => Math.max(gap / 2 + past * zoom, HERDRS_REACH),
    // The open sidebar ends in the gap. Folded it has none, since its strip is the frame itself (frame.js).
    sidebarGap = expanded(sidebar?.size?.px) ? gap : zoom;
  const panelEdge =
      row.x + row.width - margin("sheet-right-margin") - (panel?.size?.px ?? DEFAULT_PANEL_WIDTH) * zoom - gap / 2,
    // In a window too narrow for both, the side panel takes all that's right of the sidebar, and they have one edge.
    squeezed = panelEdge < row.x + gap / 2,
    panelBack = () => run("layout.resize", { id: "panel", px: DEFAULT_PANEL_WIDTH }),
    panelShows = panel && !panel.hidden;
  if (
    past &&
    spot.x >= row.x &&
    ((panelShows && spot.x > panelEdge) || !inTerminal(spot, panesOf(strips, gap, bottom)))
  )
    return null;
  if (sidebar && !sidebar.hidden && near(spot.x, row.x - sidebarGap / 2, reach(sidebarGap))) {
    const width = sidebarStart((row.x + row.width) / zoom, panelShows ? (panel.size?.px ?? DEFAULT_PANEL_WIDTH) : 0);
    return squeezed && panelShows && sidebar.size?.px === width ? panelBack : () => resizeSidebar(width);
  }
  if (panelShows && !squeezed && near(spot.x, panelEdge, reach(gap))) return panelBack;
  const moves = evenOut(spot, strips, { gap, bottom, reach: reach(gap) });
  const next = (cx) => {
    if (!moves.length || !goesOn()) return;
    const { px, ...move } = moves.shift();
    run("pane.resize", { ...move, px: px / zoom });
    cx.timer.after(DRAWN_MS, next);
  };
  return moves.length ? next : null;
}
