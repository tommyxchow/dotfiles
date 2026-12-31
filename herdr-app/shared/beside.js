// A tab shown beside a pane of the open one, by a drag off the row of tabs (tc-tabs) or from its menu (tc-menu), and a pane put back in a
// tab of its own. The programs run on: move-pane.mjs beside the tabs' panel moves the pane where Herdr keeps its tabs, in Node, since a
// mod can't reach that.
//
// Herdr has no way to do it yet: herdrdev/herdr-app#434 and #913 ask for it, and #1452 for a pane dragged back to the row. The top of
// move-pane.mjs says which of their pull requests would let that file go. None of them drags a tab onto a pane, so the drag here stays.
// #2164 also lets a pane be dragged up to a row marked with `.pane_drop()`.
//
// While a tab is off the row it's drawn by a see-through popup over the whole window, so a move of the pointer draws that alone, never the
// row or a page. The popup has the keyboard until then, so Esc is its own and never reaches a session, and it's what hears the drop:
// whatever closes it calls the drag off.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, focused, layout, notify, openOverlay, props, run, settings, shared } from "herdr";
import { PLACES } from "./open-page.js";
import { isUpSince, panesOf, stripsOf } from "./edges.js";
import { GAP_PX, apart } from "./gaps.js";
import { textPx } from "./lines.js";
import { landing } from "./landing.js";
import { ROW, TEXT, lookOf, raised, tipFill } from "./look.js";
import { panelKeys, GLIDE, HELD, NEXT, isStill, windowTall } from "./motion.js";
import { navCorner } from "./nav-button.js";
import { panes, setShared, spaces } from "./one-read.js";
import { menuTall } from "./open-menu.js";
import { MOD, noteAt, pageIn, pageOf } from "./pages.js";
import { LISTENS } from "./own-keys.js";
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
  // The most the popup has the keyboard for after a drop, since words typed right after are the session's. It goes as soon as another has the
  // preview, which stays until the real pane is there, or this long.
  LIT_MS = 400,
  STANDS_MS = 3000,
  // Herdr says a pane has moved a moment before it draws it. The longest that's waited for.
  DRAWN_MS = 600,
  // Once the real pane is there, the one that stood for it fades off it.
  /** @type {Transition} */
  FADES = { duration: 140, easing: "ease-out" },
  // Nothing shows before this, since every drag comes off the row over the top half, and most go on to another.
  FIRST_MS = 120,
  // How long a preview takes to draw back to the edge it came from.
  LEAVES_MS = GLIDE.response + 2 * NEXT,
  // How much nearer another side has to be, as a share of the pane, so a hand that wavers between two doesn't send it back and forth.
  STAYS = 0.03,
  // Herdr has the new place within 0.1 seconds, and a busy computer takes longer.
  LIMIT_MS = 12_000;

/** @type {("left" | "top" | "opacity")[]} */
const MOVES = ["left", "top", "opacity"];

const within = (tab) => panes().filter((pane) => pane.tab === tab);
// What only fits in a tab once: each of our pages (open-page.js), and Files and Changes, which follow the session beside them.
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
// Waits until Herdr shows `pane` in another tab than `from`, or `sent` came to nothing. A move is done a moment before the panels hear of it.
async function shown(cx, sent, pane, from) {
  let over = false;
  sent.then(() => {
    over = true;
  });
  const isThere = () => panes().some((one) => one.pane === pane && one.tab !== from);
  while (!isThere() && !over) await cx.sleep(LOOK_MS);
  if (!isThere() && !(await sent)) return false;
  for (let waited = 0; waited < DRAWN_MS && !isThere(); waited += LOOK_MS) await cx.sleep(LOOK_MS);
  return true;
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
// The tab `id` on that side of `pane`, and whether it went. The keyboard stays where it is.
async function putBeside(cx, id, pane, side) {
  const moved = within(id),
    name = nameGiven(id),
    zoomed = panes().some((one) => one.pane === pane && one.zoomed);
  if (!moved.length || !(await shown(cx, move("beside", id, pane, side, ...(name ? [name] : [])), moved[0].pane, id)))
    return false;
  // Written each time, so an older name never comes back.
  keepName(leadOf(moved).pane, moved.length > 1 || moved[0].mod || moved[0].name ? name : null);
  if (zoomed) run("pane.zoom", { pane }); // Or it would be behind it.
  for (const one of moved) if (one.mod === MOD) noteAt(one.pane, { place: SIDES[side], beside: pane });
  return true;
}
// What a menu or the popup of a drag starts ends as it closes, whatever owner the work is given, and then nothing knew the pane was there. So
// the row of tabs does it, which is always there, and hears of it by a command (tell.js says why nothing less will do).
export const MOVES_TAB = "move-tab";
function rowDoes(...job) {
  now.job = job; // Only the last, so one the row never heard of isn't done with a later one.
  run(`${LISTENS}.${MOVES_TAB}`);
}
const JOBS = { beside: putBeside, apart: putApart, drop: putDropped };
export function doJob(cx) {
  const [what, ...args] = now.job ?? [];
  now.job = null;
  if (what) cx.spawn((cx) => JOBS[what](cx, ...args));
}
async function putApart(cx, pane, called, tab) {
  if (!(await shown(cx, move("apart", pane, ...(called ? [called] : [])), pane, tab))) return;
  keepName(pane);
  const id = panes().find((one) => one.pane === pane)?.tab;
  if (id) run("tab.select", { id });
}
async function putDropped(cx, up, { pane: to, side }) {
  const { pane } = within(up.id)[0] ?? {},
    since = Date.now();
  try {
    const went = await putBeside(cx, up.id, to, side);
    for (let waited = 0; went && waited < DRAWN_MS && !isUpSince(pane, since); waited += LOOK_MS)
      await cx.sleep(LOOK_MS);
  } finally {
    if (now.up === up) putBack();
  }
}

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
    go: () => rowDoes("beside", id, pane, side),
  }));
}
// Whether a tab has another before it and after it in its row.
export const tabSides = (id) => {
  const tabs = spaces().find((one) => one.tabs.some((tab) => tab.id === id))?.tabs ?? [],
    at = tabs.findIndex((tab) => tab.id === id);
  return [at > 0, at >= 0 && at < tabs.length - 1];
};
export const tabMenu = (id) => {
  const sides = besideRows(id).length,
    moves = tabSides(id).filter(Boolean).length;
  return { width: 240, height: menuTall(2 + moves + sides + (sides > 1 ? HEADING : 0)) };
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
    go: () => rowDoes("apart", pane, called, tab),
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
// The pane at `at` and the side of it that's nearest, with the half it would take. `was` is where it would have gone until now.
export function landsOn(areas, at, was = null) {
  const area = areas.find(
    ({ left, right, top, bottom }) => at.x >= left && at.x < right && at.y >= top && at.y < bottom,
  );
  if (!area) return null;
  const { id, left, right, top, bottom } = area,
    x = (at.x - left) / (right - left),
    y = (at.y - top) / (bottom - top),
    far = { left: x, right: 1 - x, top: y, bottom: 1 - y };
  if (was?.pane === id) far[was.side] -= STAYS;
  const [side] = Object.entries(far).reduce((a, b) => (b[1] < a[1] ? b : a));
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
  overlay("popup", overWindow(), { offRow: true });
  return true;
}
const overWindow = () => ({
  at: { x: 0, y: 0 },
  width: globalThis.window.viewport_size().width / (settings().zoom ?? 1),
  height: windowTall(),
});
// Over the half a tab was dropped in, and the gap around it. The rest of the window takes a click meanwhile.
const overHalf = ({ left, right, top, bottom }, zoom) => ({
  at: { x: left / zoom - GAP_PX, y: top / zoom - GAP_PX },
  width: (right - left) / zoom + 2 * GAP_PX,
  height: (bottom - top) / zoom + 2 * GAP_PX,
});
// A `window` never takes the keyboard.
const overlay = (/** @type {"popup" | "window"} */ kind, box, props) =>
  openOverlay({ mod: "tc-tabs", kind, frame: "none", ...box, props });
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
  // `ghost(t, look, id)` draws the tab as it is under the pointer, and `face(id)` has its name and icon.
  constructor(ghost, face, cx) {
    this.ghost = ghost;
    this.face = () => (this.had = face(this.up?.id) ?? this.had); // Its tab is gone once its pane is there, a moment before this is.
    this.up = now.up;
    this.settles = Boolean(props().settles); // After the drop, with no keyboard and no pointer of its own.
    this.focus = cx.focus_handle();
    if (!this.settles) this.focus.focus();
    this.lands = []; // The previews on screen, { id, to, open }: the one where it would go, and any that's on its way out.
    this.made = 0;
    this.ready = isStill();
    this.aim(cx);
    cx.timer.after(FIRST_MS, (cx) => {
      this.ready = true;
      this.aim(cx);
      cx.notify();
    });
    if (this.settles && this.up?.moving) {
      this.lands = [{ id: "lands", to: this.up.moving, open: true }];
      cx.timer.after(NEXT, (cx) => {
        this.up.handed = this.settled = true;
        cx.notify();
      });
      cx.timer.after(STANDS_MS, () => this.close());
    }
    cx.timer.every(LOOK_MS, (cx) => {
      if (!this.settles && this.up?.handed) return this.close();
      if (this.up && now.up === this.up) return;
      if (!this.up?.shows || isStill()) return this.close(); // It can open once the drag is over already.
      if (this.fades) return Date.now() - this.fades < FADES.duration || this.close();
      this.fades = Date.now();
      cx.notify();
    });
  }
  // Where it would go now, and what shows that: it comes up from the window's side of that half, slides to another half of the same pane, and
  // draws back where you leave it.
  aim(cx) {
    const { up } = this;
    if (!up || up.moving || up.no) return;
    const last = this.lands.find((one) => one.to === up.to),
      to = (up.to = landsOn(up.areas, up.at, up.to));
    if (last && last.to.pane !== to?.pane) {
      last.open = false;
      cx.timer.after(isStill() ? 0 : LEAVES_MS, (cx) => {
        if (last.open) return;
        this.lands = this.lands.filter((one) => one !== last);
        cx.notify();
      });
    }
    if (!to || !this.ready) return;
    const there = this.lands.find((one) => one.to.pane === to.pane);
    if (there) return Object.assign(there, { to, open: there.open || there.up });
    const one = { id: `lands-${++this.made}`, to, open: isStill() };
    this.lands.push(one);
    // Herdr animates a change and not a start.
    if (!one.open)
      cx.timer.after(NEXT, (cx) => {
        one.up = true; // It has been drawn at its edge.
        one.open = one.to === this.up.to;
        cx.notify();
      });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.gone();
    closeOverlay(props().overlay);
  }
  // Also where Herdr closed it by itself, as at Esc.
  gone() {
    if (now.up === this.up && !this.up?.moving) putBack();
  }
  drop(cx) {
    this.ready = true;
    this.aim(cx);
    const { up } = this,
      to = now.up === up && !up.no && up.to;
    if (!to || up.moving) return this.close();
    up.moving = to;
    const zoom = settings().zoom ?? 1,
      box = overHalf(to.half, zoom);
    // Herdr takes its place in the window's own px, and its size not.
    overlay("window", { ...box, at: { x: box.at.x * zoom, y: box.at.y * zoom } }, { offRow: true, settles: true, box });
    cx.notify();
    cx.timer.after(LIT_MS, () => this.close());
    rowDoes("drop", up, to);
  }

  // After the drop a press on it ends it. Herdr would drag it along otherwise.
  stands(el) {
    return el.on_mouse_down("left", (_e, cx) => {
      cx.stop_propagation();
      this.close();
    });
  }
  // What the pointer and the keyboard do while it's dragged.
  held(t, el, up, over) {
    return el
      .cursor_grabbing()
      .on_window_mouse_move((e, cx) => {
        if (up.moving || now.up !== up) return;
        if (e.pressed_button !== "left") return this.close(); // Let go where nothing said so.
        up.at = e.position;
        this.aim(cx);
        cx.notify();
      })
      .on_window_mouse_up("left", (e, cx) => {
        up.at = e.position;
        this.drop(cx);
      })
      .map(
        panelKeys(t, (e, cx) => {
          cx.stop_propagation();
          if (pastes(e, cx) || up.moving || over || e.key === "escape") this.close(); // A paste goes to the chat whatever else.
        }),
      );
  }
  render(t) {
    const { up } = this,
      // As tall as it says, since Herdr fits a popup to what's in it. After the drop it's drawn as over the whole window, from where it's open.
      tall = windowTall(),
      whole = this.settles
        ? this.stands(div().id("off-row").relative().w_full().h(props().box.height))
        : div().id("off-row").track_focus(this.focus).relative().w_full().h(tall);
    const over = now.up !== up; // It's in its pane or back in the row, and the preview only fades.
    if (!up || (over && !up.shows)) return whole;
    if (!up.shows) {
      up.shows = true;
      wake(OFF_ROW); // Its place in the row is empty from here on.
    }
    const zoom = settings().zoom ?? 1,
      wide = globalThis.window.viewport_size().width / zoom,
      px = this.settles ? (n) => n / zoom : (n) => (n - EDGE) / zoom, // Herdr keeps a popup that far from the window's corner, and no window.
      { corner, line } = lookOf(t),
      left = px(up.at.x) - up.grab.x,
      top = px(up.at.y) - up.grab.y;
    const { x, y } = this.settles ? props().box.at : { x: 0, y: 0 };
    const drawn = div()
      .absolute()
      .left(-x)
      .top(-y)
      .w(wide)
      .h(tall)
      .child(
        div()
          .id("landings")
          .absolute()
          .inset_0()
          .opacity(this.fades ? 0 : 1)
          .when(!isStill(), (el) => el.transition("opacity", FADES))
          .children(this.lands.map((one) => landing(t, { ...one, face: this.face(), zoom, px }))),
      )
      .when(!over || Boolean(up.moving), (el) =>
        el.child(
          div()
            .id("held")
            .absolute()
            .left(left)
            .top(top)
            .opacity(this.settled ? 0 : 1)
            .when(!isStill(), (el) => MOVES.reduce((el, one) => el.transition(one, this.settled ? FADES : HELD), el))
            // Lifted off the row, it's as high as what floats over everything.
            .rounded(navCorner(t))
            .map(raised.menu)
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
    return (this.settles ? whole : this.held(t, whole, up, over)).child(drawn);
  }
}
