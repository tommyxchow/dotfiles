// The session picker tc-files and tc-changes start their header with: "Follow the active pane" first, then
// every live agent whose folder is a git checkout, so a worker's worktree is two clicks away.
// Each panel keeps its own `roots` cache and `pinned` session; this file finds the checkouts,
// lists the sessions and draws the button and its menu.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec } from "herdr";
import { terminals } from "./one-read.js";
import { ownTitle } from "./titles.js";
import { appIcon } from "./app-icon.js";
import { figures } from "./figures.js";
import { textPx } from "./lines.js";
import { TEXT, ICON } from "./look.js";
import { Menu, MENU_BUTTON_PX } from "./menu.js";
import { hasMark } from "./program-mark.js";
import { shownStatus } from "./waiting.js";
import { stateMark } from "./work-states.js";
import { withAnimal } from "./who.js";
import { called } from "./session-name.js";
import { spaced } from "./spaced.js";

export const machineOf = (address) => (address?.includes("/") ? address.split("/")[0] : null);
export const basename = (path) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop();
// Its terminal goes on as a shell once it quits, and `hc` then names the shell as its `agent`, so what runs there now says it.
export const isAgent = (t) => t && t.state === "live" && Boolean(t.program ? t.program.agent : t.report || t.agent);
export const rootKey = (on, cwd) => JSON.stringify([on, cwd]);
// A session's name, as tc-side's agents list names a row: the terminal's name, else its
// tc.agent label, else its title when that names the work, and its checkout's folder last.
export const sessionName = (t, root) =>
  t.name || t.labels?.["tc.agent"] || ownTitle(t.title, t.program, t.address) || basename(root);

// A folder's root is looked up again after this long, in case the checkout moved.
const ROOT_TTL = 60000;

// Each agent folder's checkout, kept in the mod's storage so a new copy of the panel (app
// start, a layout switch) names its session on the first frame. Saved ones count as stale, so
// each is checked again on the first tick.
export function savedRoots() {
  try {
    return new Map(JSON.parse(localStorage.getItem("roots") ?? "[]").map(([id, root]) => [id, { root, at: 0 }]));
  } catch {
    return new Map();
  }
}
const saveRoots = (roots) =>
  localStorage.setItem(
    "roots",
    JSON.stringify(
      [...roots]
        .filter(([, v]) => v.root)
        .slice(-100)
        .map(([id, v]) => [id, v.root]),
    ),
  );

// Finds each live agent's checkout in the background into `panel.roots`; render reads the cache.
export function resolveRoots(panel, cx) {
  if (panel.resolving) return;
  const now = Date.now();
  const stale = terminals()
    .filter((t) => isAgent(t) && t.cwd)
    .filter((t) => {
      const cached = panel.roots.get(rootKey(machineOf(t.address), t.cwd));
      return !cached || now - cached.at > ROOT_TTL;
    });
  if (!stale.length) return;
  panel.resolving = true;
  cx.spawn(async (cx) => {
    let changed = false;
    try {
      for (const t of stale) {
        const on = machineOf(t.address),
          id = rootKey(on, t.cwd);
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: t.cwd, on }).catch(() => null);
        const root = top?.code === 0 ? top.stdout.trim() : null;
        if (panel.roots.get(id)?.root !== root) changed = true;
        panel.roots.set(id, { root, at: Date.now() });
      }
    } finally {
      panel.resolving = false;
      if (changed) {
        saveRoots(panel.roots);
        cx.notify();
      }
    }
  });
}

// The sessions the picker lists, in the order they started, each with the label its row
// reads: a name two sessions share gets each one's address after it. `label` is by its own name, and `says` in plain words, for people. Start order holds a
// row in place when a session is retitled or changes status, and a new one joins at the end.
export function sessionList(roots) {
  const list = [];
  for (const t of terminals()) {
    if (!isAgent(t) || !t.cwd) continue;
    const on = machineOf(t.address),
      root = roots.get(rootKey(on, t.cwd))?.root;
    if (!root) continue;
    list.push({
      address: t.address,
      on,
      root,
      name: sessionName(t, root),
      status: shownStatus(t) || "idle",
      app: withAnimal(t.program, t.address) ?? null,
      started: t.created_ms ?? 0,
    });
  }
  list.sort((a, b) => a.started - b.started);
  const uses = {};
  for (const s of list) uses[s.name] = (uses[s.name] ?? 0) + 1;
  for (const s of list) {
    s.label = uses[s.name] > 1 ? spaced(s.name, s.address) : s.name;
    s.says = uses[s.name] > 1 ? spaced(called(s.name, s.address), s.address) : called(s.name, s.address);
  }
  return list;
}

// The picker's button: 8px of padding each side, the harness's icon, the name, its status, a pin
// while it stays on one session, and the chevron, in the order a tab has them. At most 200px, which fits a 16-character agent
// name, the longest Herdr's naming gives; a longer title cuts, and its tooltip has all of it.
const PICKER_MAX = 200;
const PIN = 12;
// What the button keeps, about "nav-flicker" whole, before the header's other parts give way.
export const PICKER_FLOOR = 120;
// Wide enough for a 25-character title beside its folder's name, so the usual row cuts neither.
const MENU_WIDTH = 360;

// The button both panels' headers start with: the session the panel shows, and a menu of "Follow the
// active pane" and every live agent whose folder is a checkout. A panel makes one in init().
export class SessionPicker {
  constructor(cx) {
    this.menu = new Menu("session-menu", cx);
  }

  // What the button shows: the picked session, else the focused pane's, else its folder.
  shown(sessions, pinned, { target, folder }) {
    const session = sessions.find((s) => s.address === (pinned ?? target)) ?? null;
    return { session, name: session?.says ?? (folder ? basename(folder) : "No folder") };
  }

  // How wide the button draws when nothing cuts it.
  px(sessions, pinned, here) {
    const { session, name } = this.shown(sessions, pinned, here);
    return Math.min(
      PICKER_MAX,
      MENU_BUTTON_PX +
        (session ? 14 + 6 : 0) +
        (hasMark(session?.app) ? ICON + 6 : 0) +
        textPx(name, TEXT) +
        (pinned ? 6 + PIN : 0),
    );
  }

  // `here` is what following focus shows: its agent's address and its folder. `room` is the most
  // the button may take and `width` the panel's, which the menu stays inside. `onPin` gets the
  // picked session's address, or null for Follow the active pane; `countOf` gives a session's row its number.
  render(t, sessions, pinned, here, { room = PICKER_MAX, width = 0, onPin, countOf = (_session) => 0 }) {
    const { session, name } = this.shown(sessions, pinned, here);
    // In a narrow header the icon gives way before the name is cut.
    const left =
        Math.min(PICKER_MAX, room) - MENU_BUTTON_PX - (session ? 14 + 6 : 0) - (pinned ? 6 + PIN : 0) - ICON - 6,
      roomy = room >= PICKER_MAX || left >= textPx(name, TEXT);
    const face = h_flex()
      .min_w(0)
      .max_w(Math.max(0, Math.min(PICKER_MAX, room) - MENU_BUTTON_PX))
      .gap(6)
      .items_center()
      .children([roomy && appIcon(session?.app, ICON, t)].filter(Boolean))
      .child(div().min_w(0).truncate().text_color(t.foreground).child(name))
      // The mark the agents list has, none for one at rest. A fixed slot, so going from working to idle doesn't move what's after it.
      // It never turns: in a panel with a menu or a scroll bar in it, Herdr lays all of it out again at each step of one that does
      // (docs/mods.md, "What a drawing costs"), and the session's tab has one that turns.
      .when(Boolean(session), (e) =>
        e.child(
          h_flex()
            .w(14)
            .flex_none()
            .items_center()
            .justify_center()
            .children([stateMark(t, session.status, true)].filter(Boolean)),
        ),
      )
      .when(Boolean(pinned), (e) => e.child(svg("mods/tc-docs/pin-fill.svg").size(PIN).flex_none().text_color(t.dim)));
    const rows = [
      {
        id: "session-follow",
        label: "Follow the active pane",
        checked: !pinned,
        line: sessions.length > 0,
        action: (cx) => onPin(null, cx),
      },
      ...sessions.map((s) => ({
        id: `session-${s.address}`,
        label: s.says,
        lead: appIcon(s.app, ICON, t),
        mark: stateMark(t, s.status, true), // Still, as the button's: the open menu is part of the panel.
        checked: pinned === s.address,
        note: basename(s.root) === s.label ? "" : basename(s.root),
        count: countOf(s) ? figures(countOf(s), TEXT) : null,
        action: (cx) => onPin(s.address, cx),
      })),
    ];
    const where = folderTip(name, session ? session.root : here.folder);
    return this.menu.render(t, face, rows, {
      width: width ? Math.min(MENU_WIDTH, width - 12) : MENU_WIDTH,
      tip: { title: pinned ? "Stays on this session" : "Following the active pane", under: where },
    });
  }
}

// A session with its folder after it, unless they're one name.
const folderTip = (name, folder) => (!folder || basename(folder) === name ? name : `${name}, in ${basename(folder)}`);
