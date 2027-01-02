// The button tc-files and tc-changes start their header with, and its menu: "Follow the active pane" first, then every live agent whose folder is a git
// checkout, so a worker's worktree is two clicks away. Each panel keeps its own `roots` cache and `pinned` session, from sessions.js.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { appIcon } from "./app-icon.js";
import { figures } from "./figures.js";
import { textPx } from "./lines.js";
import { TEXT, ICON } from "./look.js";
import { Menu, MENU_BUTTON_PX } from "./menu.js";
import { hasMark } from "./program-mark.js";
import { basename } from "./sessions.js";
import { stateMark } from "./work-states.js";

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
