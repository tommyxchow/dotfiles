// The session strip tc-files and tc-changes draw under their header: "Follow focus" first,
// then every live agent whose folder is a git checkout, so a worker's worktree is one click
// away. Each panel keeps its own `roots` cache and `pinned` session; this file finds the
// checkouts, lists the sessions and draws the chips.

import { div, svg } from "gpui-kit";
import { h_flex, Scrollbar, ScrollHandle } from "gpui-base";
import { terminals, exec, settings, window } from "herdr";
import { ownTitle } from "./titles.js";
import { figures, figuresPx } from "./figures.js";
import { fadeEdges, fades } from "./fade.js";
import { TEXT, ROW, RADIUS } from "./look.js";
import { shownStatus, waitingMark } from "./waiting.js";

export const machineOf = (address) => address?.includes("/") ? address.split("/")[0] : null;
export const basename = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
export const isAgent = (t) => t && t.state === "live" && Boolean(t.report || t.agent);
export const rootKey = (on, cwd) => JSON.stringify([on, cwd]);
// A session chip's name, as tc-side's agents list names a row: the terminal's name, else its
// tc.agent label, else its title when that names the work, and its checkout's folder last.
export const sessionName = (t, root) => t.name || t.labels?.["tc.agent"] || ownTitle(t.title, t.program, t.address) || basename(root);

// A folder's root is looked up again after this long, in case the checkout moved.
const ROOT_TTL = 60000;

// Each agent folder's checkout, kept in the mod's storage so a new copy of the panel (app
// start, a layout switch) draws its session chips on the first frame rather than a moment
// later, when they'd push everything below them down. Saved ones count as stale, so each is
// checked again on the first tick.
export function savedRoots() {
  try { return new Map(JSON.parse(localStorage.getItem("roots") ?? "[]").map(([id, root]) => [id, { root, at: 0 }])); }
  catch { return new Map(); }
}
const saveRoots = (roots) => localStorage.setItem("roots", JSON.stringify([...roots].filter(([, v]) => v.root).slice(-100).map(([id, v]) => [id, v.root])));

// Finds each live agent's checkout in the background into `panel.roots`; render reads the cache.
export function resolveRoots(panel, cx) {
  if (panel.resolving) return;
  const now = Date.now();
  const stale = terminals().filter(t => isAgent(t) && t.cwd).filter(t => {
    const cached = panel.roots.get(rootKey(machineOf(t.address), t.cwd));
    return !cached || now - cached.at > ROOT_TTL;
  });
  if (!stale.length) return;
  panel.resolving = true;
  cx.spawn(async cx => {
    let changed = false;
    try {
      for (const t of stale) {
        const on = machineOf(t.address), id = rootKey(on, t.cwd);
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: t.cwd, on }).catch(() => null);
        const root = top?.code === 0 ? top.stdout.trim() : null;
        if (panel.roots.get(id)?.root !== root) changed = true;
        panel.roots.set(id, { root, at: Date.now() });
      }
    } finally {
      panel.resolving = false;
      if (changed) { saveRoots(panel.roots); cx.notify(); }
    }
  });
}

// The sessions the strip shows, in the order they started, each with the label its chip
// reads: a name two sessions share gets each one's address after it. Start order holds a
// chip in place when a session is retitled or changes status, and a new one joins at the end.
export function sessionList(roots) {
  const list = [];
  for (const t of terminals()) {
    if (!isAgent(t) || !t.cwd) continue;
    const on = machineOf(t.address), root = roots.get(rootKey(on, t.cwd))?.root;
    if (!root) continue;
    list.push({ address: t.address, on, root, name: sessionName(t, root), status: shownStatus(t) || "idle", started: t.created_ms ?? 0 });
  }
  list.sort((a, b) => a.started - b.started);
  const uses = {};
  for (const s of list) uses[s.name] = (uses[s.name] ?? 0) + 1;
  for (const s of list) s.label = uses[s.name] > 1 ? `${s.name} · ${s.address}` : s.name;
  return list;
}

// Herdr's agents list draws status the same way, in compact form; the still clock for a
// session that only waits is tc's (waiting.js).
function statusMark(status, t) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
  if (status === "waiting") return waitingMark(t);
  if (status === "blocked") return h_flex().h(18).px(4).flex_none().items_center().justify_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("!");
  if (status === "idle") return div().size(7).flex_none().rounded_full().border(1.5).border_color(t.idle ?? t.dim);
  return div().size(7).flex_none().rounded_full().when(status === "done", (e) => e.bg(t.done ?? t.dim));
}

// Room for a whole 16-character agent name, the longest Herdr's naming gives, with its status mark.
const CHIP_MAX = 172;

// A chip's padding, as a tab's in Docs. A chip under an end's fade draws only past it.
const CHIP_PAD = 10;

// The same shape as a tab in Docs. The panels'
// header switches and Changes' compare row use it too. `count`, when above 0, is a number
// after the label, like a session's pending comments; `tip` is the hover text; `hidden`
// keeps the chip's width but draws nothing, mark included, since a spinner paints over a fade. At most CHIP_MAX wide, so a long session title
// can't crowd the row.
export function chip(id, label, selected, status, t, onClick, { count = 0, tip, hidden = false } = {}) {
  return h_flex().id(id).h(ROW).px(CHIP_PAD).gap(6).items_center().rounded(RADIUS).max_w(CHIP_MAX).flex_none().cursor_pointer()
    .when(hidden, (e) => e.opacity(0))
    .when(Boolean(tip), (e) => e.tooltip(tip))
    .when(selected, (e) => e.bg(t.selected)).hover((s) => s.bg(selected ? t.selected : t.hover)).active((s) => s.bg(t.selected))
    .text_size(TEXT).font_medium().text_color(selected ? t.foreground : t.muted).on_click((_e, cx) => onClick(cx))
    // A fixed slot, so a session going from working to idle doesn't move the chips after it.
    .when(Boolean(status), (e) => e.child(div().w(14).flex_none().flex().items_center().justify_center().when(!hidden, (slot) => slot.child(statusMark(status, t)))))
    .child(div().min_w(0).truncate().child(label))
    .when(count > 0, (e) => e.child(div().flex_none().text_size(TEXT).text_color(t.accent).child(figures(count, TEXT))));
}

// When every chip fits at this width, session chips shrink to share the row instead of
// scrolling: at full width, three sessions overflowed a 368px panel by a few pixels, and the
// cut left the last chip as a lone status ring. When they wouldn't all fit, they keep their
// width and the row scrolls, since a strip of stubs reads worse than a few whole names.
const SESSION_MIN = 72;
// "Follow focus" until its chip has been measured.
const FOLLOW_PX = 96;
// A session chip's natural width: padding, status slot and gap, its name at the UI font's
// average 0.56em, and a count after it.
const chipPx = (label, count) => 2 * CHIP_PAD + 14 + 6 + Math.ceil(label.length * TEXT * 0.56) + (count > 0 ? 6 + figuresPx(count, TEXT) : 0);
// The strip's end fades, over Follow focus when the row scrolls past it.
const STRIP_FADE = 40;
const STRIP_SOLID = 24;
// An end with session chips past it holds their "+3" in a wider solid band: room for "+99"
// 6px in and a clear 10px before it. A chip with any part under that end's fade counts as past
// it and draws nothing, so the row ends on whole chips, a gap and the count, never on half a
// name or a lone ring. A picked chip is revealed with this much room, so it's never hidden.
const MARK_SOLID = 6 + figuresPx("+99", TEXT) + 10;
const MARK_FADE = MARK_SOLID + 12;

// The strip: "Follow focus", then a chip per session, on one row that scrolls sideways, so
// it is one row high however many sessions run. The scrollbar lets a pointer reach chips
// past the edge, and picking a session scrolls its chip into view, as Herdr's tab bar does
// for the active tab. A clipped end fades into the panel while more chips sit past it. A panel
// makes one in init(), since the scroll handle must be made there, and redraws when
// `fadesMoved()` says so.
export class SessionStrip {
  constructor() {
    this.scroll = ScrollHandle.new();
    this.revealed = undefined;
    this.fadesDrawn = "";
    this.followWidth = FOLLOW_PX;
    // Each session chip's width by its address, in the scroll's px, for the chips past each edge.
    this.widths = new Map();
  }

  // The sessions past each end of the row: any part of them under that end's fade, or beyond it. Before a chip has been measured, none count.
  pastEdges(sessions) {
    const offset = this.scroll.offset().x, view = this.scroll.viewport_size().width;
    const before = [], after = [];
    let x = 3 + 3 + this.followWidth + 3;
    sessions.forEach((s, i) => {
      // One not measured yet takes the most a chip can, and isn't counted.
      const width = this.widths.get(s.address);
      if (width === undefined) { x += CHIP_MAX + 3; return; }
      if (x + CHIP_PAD < offset + MARK_FADE) before.push(i);
      else if (x + width - CHIP_PAD > offset + view - MARK_FADE) after.push(i);
      x += width + 3;
    });
    return { before, after };
  }

  // What the edges show: which fade, and how many chips sit past each end.
  edgesNow(sessions) {
    const { before, after } = this.pastEdges(sessions);
    return `${fadeEdges(this.scroll, "x")} ${before.length} ${after.length}`;
  }

  // Whether the session chips at their floors fit beside Follow focus, the row's two 3px edges
  // and the 3px gaps between its count + 3 children.
  fitsShrunk(floors) {
    const width = this.scroll.viewport_size().width;
    return width > 0 && 6 + 3 * (floors.length + 2) + this.followWidth + floors.reduce((sum, px) => sum + px, 0) <= width;
  }

  // Whether an end's fade or count has changed since the last frame, as after a reveal scrolled.
  fadesMoved() {
    return Boolean(window()?.visible) && this.edgesNow(this.sessions ?? []) !== this.fadesDrawn;
  }

  // "+3" in an end's solid band while three chips' names sit past it. Its tooltip names
  // them, and a click scrolls the nearest one into view.
  moreMark(t, sessions, indexes, side) {
    const nearest = side === "right" ? indexes[0] : indexes.at(-1);
    // On the chips' line, 4px under the strip's top.
    return h_flex().id(`session-more-${side}`).absolute().top(4).h(ROW).flex().items_center()
      .when(side === "right", (e) => e.right(0).pr(6)).when(side === "left", (e) => e.left(0).pl(6))
      .text_size(TEXT).text_color(t.dim).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip(indexes.map((i) => sessions[i].label).join(", "))
      .on_click((_e, cx) => { this.scroll.scroll_to_item(nearest + 2); cx.notify(); })
      .child(figures(`+${indexes.length}`, TEXT));
  }

  // `onPin` gets the session's address, or null for Follow focus; `countOf` gives a session's
  // chip its number. Each chip's hover names its session in full.
  render(t, sessions, pinned, onPin, countOf = () => 0) {
    // Children: the start edge, Follow focus, the sessions, the end edge. Revealing scrolls a
    // child just onto the screen, so Follow focus reveals the start edge and the last session
    // the end edge, keeping the row's 6px margin there. A chip not drawn yet waits its turn.
    const at = sessions.findIndex(s => s.address === pinned);
    const target = !pinned ? 0 : at === sessions.length - 1 ? sessions.length + 2 : at + 2;
    if (pinned !== this.revealed && (!pinned || at >= 0)) {
      this.revealed = pinned;
      this.scroll.scroll_to_item(target);
    }
    // A narrower row, or a chip before the picked one growing with a new title, could push
    // the picked chip out: reveal it again then, as Herdr's tab bar does.
    const reveal = (_size, cx) => { this.scroll.scroll_to_item(target); cx.notify(); };
    // GPUI reports sizes in window px; the scroll's offsets are script px.
    const zoom = settings().zoom ?? 1;
    this.sessions = sessions;
    for (const address of this.widths.keys()) if (!sessions.some((s) => s.address === address)) this.widths.delete(address);
    // With the 3px gap, an edge puts 6px between the row's end and its outer chip.
    const edge = () => div().w(3).h(ROW).flex_none();
    // A chip shrinks to SESSION_MIN, or stays as narrow as it is when its name is shorter.
    const floors = sessions.map((s) => Math.min(SESSION_MIN, chipPx(s.label, countOf(s))));
    const shrink = this.fitsShrunk(floors);
    const past = this.pastEdges(sessions);
    const beyond = new Set([...past.before, ...past.after]);
    this.fadesDrawn = this.edgesNow(sessions);
    return div().relative().flex_none().border_b(1).border_color(t.border)
      // Redraw only when an end's fade comes or goes, not on every wheel step.
      .on_scroll_wheel((_e, cx) => { if (this.fadesMoved()) cx.notify(); })
      .child(h_flex().id("session-strip").w_full().gap(3).py(4).overflow_x_scroll().track_scroll(this.scroll).on_size_change(reveal)
        .child(edge())
        .child(chip("session-follow", "Follow focus", !pinned, null, t, (cx) => onPin(null, cx))
          .on_size_change((size, cx) => { if (size.width / zoom !== this.followWidth) { this.followWidth = size.width / zoom; cx.notify(); } }))
        .children(sessions.map((s, i) => {
          const offEdge = beyond.has(i);
          const one = chip(`session-${s.address}`, s.label, pinned === s.address, s.status, t, (cx) => onPin(s.address, cx), { count: countOf(s), tip: s.label, hidden: offEdge })
            .when(shrink, (e) => e.flex_shrink(1).min_w(floors[i]))
            .on_size_change((size, cx) => { this.widths.set(s.address, size.width / zoom); if (i < at) reveal(size, cx); });
          // The picked chip, unless it's last, is revealed with the widest fade's room each side,
          // so no end's fade covers it. The negative margin cancels the padding, so the room
          // takes no space in the row and picking moves nothing.
          return i === at && i < sessions.length - 1
            ? h_flex().flex_none().when(shrink, (e) => e.flex_shrink(1).min_w(floors[i] + 2 * MARK_FADE)).px(MARK_FADE).mx(-MARK_FADE).child(one)
            : one;
        }))
        .child(edge()))
      .children(fadeEdges(this.scroll, "x").split(" ").filter(Boolean).flatMap((side) =>
        (side === "left" ? past.before : past.after).length > 0
          ? fades(t.background, side, MARK_FADE, MARK_SOLID)
          : fades(t.background, side, STRIP_FADE, STRIP_SOLID)))
      .when(past.before.length > 0, (e) => e.child(this.moreMark(t, sessions, past.before, "left")))
      .when(past.after.length > 0, (e) => e.child(this.moreMark(t, sessions, past.after, "right")))
      // In the 4px under the chips, so the bar never takes a click meant for one.
      .child(Scrollbar.horizontal("session-strip").viewport_from_layout().absolute().left(0).right(0).bottom(0).h(4));
  }
}
