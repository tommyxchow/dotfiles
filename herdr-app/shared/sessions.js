// The session strip tc-files and tc-changes draw under their header: "Follow focus" first,
// then every live agent whose folder is a git checkout, so a worker's worktree is one click
// away. Each panel keeps its own `roots` cache and `pinned` session; this file finds the
// checkouts, lists the sessions and draws the chips.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { terminals, exec } from "herdr";
import { ownTitle } from "./titles.js";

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

// The sessions the strip shows, each with the label its chip reads: a name two sessions
// share gets each one's address after it.
export function sessionList(roots) {
  const list = [];
  for (const t of terminals()) {
    if (!isAgent(t) || !t.cwd) continue;
    const on = machineOf(t.address), root = roots.get(rootKey(on, t.cwd))?.root;
    if (!root) continue;
    list.push({ address: t.address, on, root, name: sessionName(t, root), status: t.status || "idle" });
  }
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
// after the label, like a session's pending comments.
export function chip(id, label, selected, status, t, onClick, count = 0) {
  return h_flex().id(id).h(24).px(8).gap(6).items_center().rounded(7).max_w(200).flex_none().cursor_pointer()
    .when(selected, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected))
    .text_size(12.5).text_color(selected ? t.foreground : t.muted).on_click((_e, cx) => onClick(cx))
    // A fixed slot, so a session going from working to idle doesn't move the chips after it.
    .when(Boolean(status), (e) => e.child(div().w(14).flex_none().flex().items_center().justify_center().child(statusMark(status, t))))
    .child(div().min_w(0).truncate().child(label))
    .when(count > 0, (e) => e.child(div().flex_none().text_size(11.5).text_color(t.accent).child(String(count))));
}

// The strip: "Follow focus", then a chip per session. `onPin` gets the session's address,
// or null for Follow focus; `countOf` gives a session's chip its number.
export function sessionStrip(t, sessions, pinned, onPin, countOf = () => 0) {
  return h_flex().flex_none().flex_wrap().gap(3).p(6).border_b(1).border_color(t.border)
    .child(chip("session-follow", "Follow focus", !pinned, null, t, (cx) => onPin(null, cx)))
    .children(sessions.map(s => chip(`session-${s.address}`, s.label, pinned === s.address, s.status, t, (cx) => onPin(s.address, cx), countOf(s))));
}
