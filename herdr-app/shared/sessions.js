// The session strip tc-files and tc-changes draw under their header: "Follow focus" first,
// then every live agent whose folder is a git checkout, so a worker's worktree is one click
// away. Each panel keeps its own `roots` cache and `pinned` session; this file finds the
// checkouts, lists the sessions and draws the chips.

import { div, svg } from "gpui-kit";
import { h_flex, Scrollbar, ScrollHandle } from "gpui-base";
import { terminals, exec, window } from "herdr";
import { ownTitle } from "./titles.js";
import { figures } from "./figures.js";
import { FADE_PX, fadeEdges, fades } from "./fade.js";

export const machineOf = (address) => address?.includes("/") ? address.split("/")[0] : null;
export const basename = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop();
export const isAgent = (t) => t && t.state === "live" && Boolean(t.report || t.agent);
export const rootKey = (on, cwd) => JSON.stringify([on, cwd]);
// A session chip's name, as tc-side's agents list names a row: the terminal's name, else its
// tc.agent label, else its title when that names the work, and its checkout's folder last.
const sessionName = (t, root) => t.name || t.labels?.["tc.agent"] || ownTitle(t.title, t.program, t.address) || basename(root);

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
    list.push({ address: t.address, on, root, name: sessionName(t, root), status: t.status || "idle", started: t.created_ms ?? 0 });
  }
  list.sort((a, b) => a.started - b.started);
  const uses = {};
  for (const s of list) uses[s.name] = (uses[s.name] ?? 0) + 1;
  for (const s of list) s.label = uses[s.name] > 1 ? `${s.name} · ${s.address}` : s.name;
  return list;
}

// Herdr's agents list draws status the same way, in compact form.
function statusMark(status, t) {
  if (status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900);
  if (status === "blocked") return h_flex().h(18).px(4).flex_none().items_center().justify_center().rounded(5).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).child("!");
  if (status === "idle") return div().size(7).flex_none().rounded_full().border(1.5).border_color(t.idle ?? t.dim);
  return div().size(7).flex_none().rounded_full().when(status === "done", (e) => e.bg(t.done ?? t.dim));
}

// Herdr's Files and Changes toggles in the tab bar, at 24px to fit a 32px bar. The panels'
// header switches and Changes' compare row use it too. `count`, when above 0, is a number
// after the label, like a session's pending comments; `tip` is the hover text. At most
// 120px wide, so a long session title can't crowd the row.
export function chip(id, label, selected, status, t, onClick, { count = 0, tip } = {}) {
  return h_flex().id(id).h(24).px(8).gap(6).items_center().rounded(7).max_w(120).flex_none().cursor_pointer()
    .when(Boolean(tip), (e) => e.tooltip(tip))
    .when(selected, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
    .text_size(12.5).text_color(selected ? t.foreground : t.muted).on_click((_e, cx) => onClick(cx))
    // A fixed slot, so a session going from working to idle doesn't move the chips after it.
    .when(Boolean(status), (e) => e.child(div().w(14).flex_none().flex().items_center().justify_center().child(statusMark(status, t))))
    .child(div().min_w(0).truncate().child(label))
    .when(count > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.accent).child(figures(count, 11))));
}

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
  }

  // Whether an end's fade has come or gone since the last frame, as after a reveal scrolled.
  fadesMoved() {
    return Boolean(window()?.visible) && fadeEdges(this.scroll, "x") !== this.fadesDrawn;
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
    // With the 3px gap, an edge puts 6px between the row's end and its outer chip.
    const edge = () => div().w(3).h(24).flex_none();
    return div().relative().flex_none().border_b(1).border_color(t.border)
      // Redraw only when an end's fade comes or goes, not on every wheel step.
      .on_scroll_wheel((_e, cx) => { if (this.fadesMoved()) cx.notify(); })
      .child(h_flex().id("session-strip").w_full().gap(3).py(6).overflow_x_scroll().track_scroll(this.scroll).on_size_change(reveal)
        .child(edge())
        .child(chip("session-follow", "Follow focus", !pinned, null, t, (cx) => onPin(null, cx)))
        .children(sessions.map((s, i) => {
          const one = chip(`session-${s.address}`, s.label, pinned === s.address, s.status, t, (cx) => onPin(s.address, cx), { count: countOf(s), tip: s.label })
            .when(i < at, (e) => e.on_size_change(reveal));
          // The picked chip, unless it's last, is revealed with a fade's width of room each side,
          // so no end's fade covers it. The negative margin cancels the padding, so the room
          // takes no space in the row and picking moves nothing.
          return i === at && i < sessions.length - 1 ? div().flex_none().px(FADE_PX).mx(-FADE_PX).child(one) : one;
        }))
        .child(edge()))
      .children(fades(t.background, this.fadesDrawn = fadeEdges(this.scroll, "x")))
      // In the 6px under the chips, so the bar never takes a click meant for one.
      .child(Scrollbar.horizontal("session-strip").viewport_from_layout().absolute().left(0).right(0).bottom(0).h(6));
  }
}
