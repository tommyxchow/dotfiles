// A tab shown beside a pane of the open one, by a drag off the row of tabs (tc-tabs) or from its menu (tc-menu), and a pane put back in a
// tab of its own. The programs run on: move-pane.mjs beside the tabs' panel moves the pane where Herdr keeps its tabs, in Node, since a
// mod can't reach that.
//
// Herdr has no way to do it yet: herdrdev/herdr-app#434 and #913 ask for it, #1452 for a pane dragged back to the row, and their pull
// request #1756 builds it. Once that's out, this file and move-pane.mjs go, with what calls them.
//
// While a tab is off the row it's drawn by a see-through popup over the whole window, so a move of the pointer draws that alone, never the
// row or a page. The popup has the keyboard until then, so Esc is its own and never reaches a session, and it's what hears the drop:
// whatever closes it calls the drag off.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, focused, layout, notify, openOverlay, props, run, settings, shared } from "herdr";
import { PLACES } from "./docs-open.js";
import { panesOf, stripsOf } from "./edges.js";
import { GAP_PX, apart } from "./gaps.js";
import { textPx } from "./lines.js";
import { FLOAT_PAD, ROW, TEXT, lookOf, raised, tipFill } from "./look.js";
import { GLIDE, sprung, windowTall } from "./motion.js";
import { panes, setShared, spaces } from "./one-read.js";
import { menuTall } from "./open-menu.js";
import { MOD, noteAt, pageIn, pageOf } from "./pages.js";
import { EDGE } from "./place.js";
import { PANELS } from "./panel-tab.js";
import { pastes } from "./paste.js";
import { findNode } from "./sidebar.js";
import { leadOf, liveTerminals, tabFace } from "./tab.js";
import { wake } from "./tell.js";
import { helper } from "./where.js";

// What's off the row, or null: { id, grab, look, at, areas, no, shows, moving }. Our panels run in one engine, each with a copy of this file.
const now = (globalThis.tcBeside ??= { up: null });
// The row draws itself again as its tab comes off, and as it's back.
export const OFF_ROW = "tc.beside";
export const offRow = () => now.up;

// The sides, by what move-pane.mjs calls them, in the order of the menu, and what each is among the places a page can have.
const SIDES = { right: "beside", left: "left", top: "above", bottom: "below" };
const HEADING = 1.1; // In rows, a menu's small heading.
const LOOK_MS = 50,
  // How long the half stays lit after a drop. The popup has the keyboard until it goes, and words typed right after are the session's.
  LIT_MS = 400,
  // Herdr has the new place within 0.1 seconds, and a busy computer takes longer.
  LIMIT_MS = 12_000;

const within = (tab) => panes().filter((pane) => pane.tab === tab);
// What only fits in a tab once: each of our pages (docs-open.js), and Files and Changes, which follow the session beside them.
const onceIn = (pane) => (pane.mod === MOD ? pageIn(pane.pane) : (pane.mod ?? null));
const nameOf = (one) => (PANELS.find(({ mod }) => mod === one) ?? pageOf(one))?.name ?? "That";

// Whether the tab `id` can be shown beside the open one, as { to, no }: `to` is the open tab and `no` why it can't go there. Null where it isn't
// offered at all: the open tab itself, or a space on another computer, whose tabs that computer keeps.
export function besideOpen(id) {
  const space = spaces().find((one) => one.active),
    to = space?.tabs.find((tab) => tab.active)?.id;
  if (!to || to === id || space.machine || !space.tabs.some((tab) => tab.id === id)) return null;
  const here = within(to).map(onceIn),
    twice = within(id)
      .map(onceIn)
      .find((one) => one && here.includes(one));
  return { to, no: twice ? `${nameOf(twice)} is already here` : null };
}

// Why one that isn't offered stays in the row, for a hand that pulled it down all the same.
function whyStays(id) {
  const space = spaces().find((one) => one.active);
  if (!space?.tabs.some((tab) => tab.id === id)) return null;
  return space.machine
    ? "Tabs on another computer can't be put side by side yet"
    : "This tab is open. Open another one, then drag this onto it";
}

async function move(...args) {
  try {
    const { code, stdout, stderr } = await helper("tc-tabs/move-pane.mjs", args, { timeout: LIMIT_MS });
    if (code === 0) return String(stdout).trim();
    throw new Error(String(stderr).trim());
  } catch (err) {
    notify({ title: "Couldn't move it", body: err?.message || "Nothing changed.", level: "error" });
    return null;
  }
}
// Waits until Herdr shows `pane` in another tab than `from`, or `sent` came to nothing.
async function shown(cx, sent, pane, from) {
  let over = false;
  sent.then(() => {
    over = true;
  });
  const isThere = () => panes().some((one) => one.pane === pane && one.tab !== from);
  while (!isThere() && !over) await cx.sleep(LOOK_MS);
  return isThere() || Boolean(await sent);
}

// What someone called the tab, and not Herdr, which names one after its program.
function nameGiven(id) {
  const tab = spaces()
    .flatMap(({ tabs }) => tabs)
    .find((one) => one.id === id);
  return tab && tabFace(tab, panes(), liveTerminals()).given && tab.name;
}
// A session on its own shows its tab's name on the bar over it meanwhile, where you can change it, and brings it back (move-pane.mjs). For
// a page, a tab that was split, or a session with another name of its own, it's kept here, by the pane the tab was named after: { [pane]: name }.
const NAMES = "tc.beside.names";
function keepName(pane, name) {
  const kept = /** @type {Record<string, string>} */ (shared(NAMES) ?? {});
  if (kept[pane] === name) return;
  const there = new Set(panes().map((one) => one.pane));
  setShared(
    NAMES,
    Object.fromEntries(Object.entries({ ...kept, [pane]: name }).filter(([id, is]) => is && there.has(id))),
  );
}
// The tab `id` on that side of `pane`. The keyboard stays where it is.
async function putBeside(cx, id, pane, side) {
  const moved = within(id),
    name = nameGiven(id),
    zoomed = panes().some((one) => one.pane === pane && one.zoomed);
  if (!moved.length || !(await shown(cx, move("beside", id, pane, side, ...(name ? [name] : [])), moved[0].pane, id)))
    return;
  // Written each time, so an older name never comes back.
  keepName(leadOf(moved).pane, moved.length > 1 || moved[0].mod || moved[0].name ? name : null);
  if (zoomed) run("pane.zoom", { pane }); // Or it would be behind it.
  for (const one of moved) if (one.mod === MOD) noteAt(one.pane, { place: SIDES[side], beside: pane });
}
// Its `cx` is of a menu or a popup that has closed by the time it's done.
const outlives = (cx, work) => cx.spawn(work, { owner: null });

// ---- the menus

export function besideRows(id) {
  const can = besideOpen(id),
    here = can ? within(can.to) : [],
    pane = (here.find((one) => one.zoomed) ?? here.find((one) => one.pane === focused()?.pane) ?? here[0])?.pane;
  if (!pane) return [];
  if (can.no) return [{ id: "beside", label: can.no, icon: PLACES.beside[0], off: true }];
  return Object.entries(SIDES).map(([side, place], i) => ({
    id: `beside-${side}`,
    label: PLACES[place][1],
    icon: PLACES[place][0],
    ...(!i && { title: "Show beside this tab" }),
    go: (cx) => outlives(cx, (cx) => putBeside(cx, id, pane, side)),
  }));
}
export const tabMenu = (id) => {
  const sides = besideRows(id).length;
  return { width: 240, height: menuTall(2 + sides + (sides > 1 ? HEADING : 0)) };
};
// For a pane of a split. You go along with it, as with a tab you open.
export function apartRow(pane) {
  const all = panes(),
    its = all.find((one) => one.pane === pane),
    tab = its?.tab,
    called = shared(NAMES)?.[pane] ?? PANELS.find(({ mod }) => mod === its?.mod)?.name, // As openPanelTab calls theirs.
    space = spaces().find((one) => one.tabs.some(({ id }) => id === tab));
  if (!tab || space?.machine || !all.some((one) => one.tab === tab && one.pane !== pane)) return null;
  return {
    id: "own-tab",
    label: "Move to its own tab",
    icon: PLACES.tab[0],
    go: (cx) =>
      outlives(cx, async (cx) => {
        if (!(await shown(cx, move("apart", pane, ...(called ? [called] : [])), pane, tab))) return;
        keepName(pane);
        const id = panes().find((one) => one.pane === pane)?.tab;
        if (id) run("tab.select", { id });
      }),
  };
}

// ---- where the panes are

// The open tab's panes that show, in window px. In a split the strips over them say (edges.js), and one alone has all there is under the
// `row` of tabs.
function areasIn(tab, row) {
  const zoom = settings().zoom ?? 1,
    root = layout(),
    gaps = apart(),
    gap = (gaps ? GAP_PX : 1) * zoom,
    margin = (id) => (gaps ? (findNode(root, id)?.size?.px ?? 0) * zoom : 0),
    panel = findNode(root, "panel"),
    all = within(tab),
    bottom = windowTall() * zoom - margin("work-bottom"),
    only = all.find((one) => one.zoomed) ?? (all.length === 1 ? all[0] : null);
  if (!only) return panesOf(stripsOf(all.map((one) => one.pane)), gap, bottom);
  const side = panel && !panel.hidden ? (panel.size?.px ?? 0) * zoom + gap : 0;
  return [
    {
      id: only.pane,
      left: row.x,
      right: row.x + row.width - margin("sheet-right-margin") - side,
      top: row.y + row.height,
      bottom,
    },
  ];
}
// The pane at `at` and the side of it that's nearest, with the half it would take.
export function landsOn(areas, at) {
  const area = areas.find(
    ({ left, right, top, bottom }) => at.x >= left && at.x < right && at.y >= top && at.y < bottom,
  );
  if (!area) return null;
  const { id, left, right, top, bottom } = area,
    x = (at.x - left) / (right - left),
    y = (at.y - top) / (bottom - top),
    [side] = Object.entries({ left: x, right: 1 - x, top: y, bottom: 1 - y }).reduce((a, b) => (b[1] < a[1] ? b : a));
  const half = { left, right, top, bottom };
  if (side === "left" || side === "right") half[side === "left" ? "right" : "left"] = (left + right) / 2;
  else half[side === "top" ? "bottom" : "top"] = (top + bottom) / 2;
  return { pane: id, side, half };
}

// ---- the drag

// The row hands over the tab `id`, held at `grab` from its corner and drawn as `look` says. False where it can't go anywhere.
// One that can't is let off all the same once it's `far` down, to say why.
export function takeOff(id, { grab, look, at, row, far = false }) {
  const can = besideOpen(id),
    no = can ? can.no : far && whyStays(id);
  if (!can && !no) return false;
  now.up = { id, grab, look, at, no, areas: can ? areasIn(can.to, row) : [], shows: false, moving: false };
  openOverlay({
    mod: "tc-tabs",
    kind: "popup",
    frame: "none",
    width: globalThis.window.viewport_size().width / (settings().zoom ?? 1),
    height: windowTall(),
    at: { x: 0, y: 0 },
    props: { offRow: true },
  });
  return true;
}
export function putBack() {
  if (!now.up) return;
  now.up = null;
  wake(OFF_ROW);
}
// The button is up. The popup has heard it too and moves the tab, unless it was closed, and then nothing does.
export const letGo = (cx) => {
  const { up } = now;
  cx.timer.after(LOOK_MS, () => {
    if (up && now.up === up && !up.moving) putBack();
  });
};

export class OffRow {
  // `ghost(t, look, id)` draws the tab as it is under the pointer.
  constructor(ghost, cx) {
    this.ghost = ghost;
    this.up = now.up;
    this.focus = cx.focus_handle();
    this.focus.focus();
    cx.timer.every(LOOK_MS, () => {
      if (!this.up || now.up !== this.up) this.close(); // It can open once the drag is over already.
    });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    if (now.up === this.up && !this.up?.moving) putBack();
    closeOverlay(props().overlay);
  }
  drop(cx) {
    const { up } = this,
      to = now.up === up && !up.no && landsOn(up.areas, up.at);
    if (!to || up.moving) return this.close();
    up.moving = to;
    cx.notify();
    cx.timer.after(LIT_MS, () => this.close());
    outlives(cx, async (cx) => {
      try {
        await putBeside(cx, up.id, to.pane, to.side);
      } finally {
        if (now.up === up) putBack();
      }
    });
  }

  render(t) {
    const { up } = this,
      // As tall as it says, since Herdr fits a popup to what's in it.
      whole = div().id("off-row").track_focus(this.focus).relative().w_full().h(windowTall());
    if (!up || now.up !== up) return whole;
    if (!up.shows) {
      up.shows = true;
      wake(OFF_ROW); // Its place in the row is empty from here on.
    }
    const zoom = settings().zoom ?? 1,
      wide = globalThis.window.viewport_size().width / zoom,
      px = (n) => (n - EDGE) / zoom, // Herdr keeps a popup that far from the window's corner.
      to = up.moving || (up.no ? null : landsOn(up.areas, up.at)),
      { box, corner, line, press } = lookOf(t);
    return whole
      .cursor_grabbing()
      .on_window_mouse_move((e, cx) => {
        if (up.moving) return;
        if (now.up !== up || e.pressed_button !== "left") return this.close(); // Let go where nothing said so.
        up.at = e.position;
        cx.notify();
      })
      .on_window_mouse_up("left", (e, cx) => {
        up.at = e.position;
        this.drop(cx);
      })
      .on_key_down((e, cx) => {
        cx.stop_propagation();
        if (pastes(e, cx) || up.moving || e.key === "escape") this.close(); // A paste goes to the chat whatever else.
      })
      .when(Boolean(to), (el) => {
        const { left, right, top, bottom } = to.half;
        return el.child(
          sprung(
            div()
              .id("lands")
              .absolute()
              .left(px(left) + FLOAT_PAD)
              .top(px(top) + FLOAT_PAD)
              .w((right - left) / zoom - 2 * FLOAT_PAD)
              .h((bottom - top) / zoom - 2 * FLOAT_PAD)
              .rounded(box)
              .bg(press),
            GLIDE,
            "left",
            "top",
            "width",
            "height",
          ),
        );
      })
      .when(!up.moving, (el) =>
        el.child(
          div()
            .absolute()
            .left(px(up.at.x) - up.grab.x)
            .top(px(up.at.y) - up.grab.y)
            .child(this.ghost(t, up.look, up.id))
            .when(Boolean(up.no), (el) =>
              el.child(
                h_flex()
                  .id("why-not")
                  .absolute()
                  .top(px(up.at.y) - up.grab.y + 2 * ROW + 4 > windowTall() - 2 * EDGE ? -(ROW + 4) : ROW + 4)
                  .left(Math.min(0, wide - 2 * EDGE - px(up.at.x) + up.grab.x - textPx(up.no, TEXT) - 24)) // Whole, at the window's edge too.
                  .h(ROW)
                  .px(8)
                  .items_center()
                  .rounded(corner)
                  .border_1()
                  .border_color(line)
                  .bg(tipFill(t))
                  .map(raised.tip)
                  .text_size(TEXT)
                  .text_color(t.foreground)
                  .whitespace_nowrap()
                  .child(up.no),
              ),
            ),
        ),
      );
  }
}
