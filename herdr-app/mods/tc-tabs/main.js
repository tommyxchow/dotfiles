// Modified by tc from Herdr's sheet-tabs (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in
// the dotfiles repo). This copy draws the row over the sheet in the `tc` layout. Changes here:
// - Dragging a tab shows where it lands before the drop: it lifts and follows the pointer, and the others step aside
//   (Herdr shows nothing until the drop, which takes the place of the tab under it). Let go well below the row and
//   nothing moves. Tabs slide to a new place, after a drop or when one closes (Herdr's jump).
// - A tab that isn't open can be dragged down off the row, onto a side of a pane, and goes on there beside it (shared/beside.js).
// - A closed tab fades where it stood as the next one comes over it (gone-tab.js, Herdr's is gone at once).
// - The middle button closes a tab, in the row and in the list of all of them (hidden.js), and asks first where words are typed in it.
// - The × of a tab with a session in it asks just under itself, and says what closing it would lose (shared/close-check.js).
// - HQ's tab has no ×, and stays until its right-click menu closes it.
// - A pinned tab stands first as a small tile, with its name only while it's open, and HQ is pinned until you unpin it (shared/tab-pins.js).
// - Closing a tab asks first while an agent in it is working or waits on you (shared/close-tab.js). The keys that close a tab or a pane
//   come here too (set-keys.mjs), so they ask as well.
// - A tab's name, picture and mark come from shared/tab.js: an agent is called and marked as its row in the sidebar is, a shell
//   by its folder, and Home and Docs have their icons. Every icon keeps its color (Herdr fades those of closed tabs).
// - A closed tab under the pointer lights up as a row does, and the open one stands clear of the sheet, with an edge of its own (Herdr's joins it).
// - A tab ends as far after its name as it starts before its picture. Under the pointer the × takes the end of the name, always at the tab's right
//   end, and only a tab whose name is a few letters has room for it at rest. No tab moves for it.
// - How an agent is doing is on its picture's corner.
// - Color on a tab says how it's doing and nothing else: a red tint and a dot while it needs you, a check once it
//   finished and until you look, amber while it works (Herdr has a mark on each, and no fill).
// - Resting on an agent's tab opens the card its row in the sidebar has. The Docs tab goes by the doc in it, or by one that
//   began to ask while it was behind another, with the dot and the tint an agent's has, or how many ask (shared/doc-tab.js). Every tooltip is ours (shared/tip.js), and any other tab's says its full name where that's cut
//   (Herdr's is the open tab's name).
// - No tab changes width while the pointer is on the row, but the one that comes where another closed is as wide as that one was, so closing one
//   after another stays under it.
// - With less room the widest get narrower first, and then the row goes sideways and rests on whole tabs (shared/tab-strip.js): a
//   thumb wheel, a swipe or Shift with the wheel moves it, and a plain wheel still goes from tab to tab. Herdr's row fades the
//   tab it cuts at each end, and has a count of the hidden ones there.
// - The new tab menu and the list of tabs hang under their button (Herdr's open over it, at the pointer), and
//   the new tab and right-click menus are ours (tc-menu).
// - The count of all tabs turns red and says how many need you when one of them is out of view, with those first in its list, and
//   has the orange mark when the work of one out of view went wrong.
// - Tabs never take the last stretch before Files and Changes, so there's always somewhere to grab the window (Herdr leaves
//   10px there, and tabs take the rest).
// - It's the only row over a session alone in its tab: where that works is said before Files and Changes, and a button beside it splits it
//   and copies its folder or branch (Herdr has a second row with the same name and icon again). All of it gives way to the tabs, though with
//   one space, which the sidebar has no list of, they leave some room for where that works.
// - A notice is said in the empty stretch between the tabs and Files and Changes, in place of those (strip-notice.js, Herdr's is a card in
//   the bottom right corner).
// - The last button before the window's own takes a still of the window to comment on (shared/stills.js). It's there at every width, so it's
//   always in the same place.
// - A double click on an edge you can drag, the sidebar's, the side panel's or one between panes, puts it back to its first size
//   (shared/edges.js). It's heard here since this row is always there.
// - Colors, corners, text and icons are the look our mods share (shared/look.js), and Changes has a branch for its icon.

import { View, div, svg } from "gpui-kit";
import { Button, h_flex } from "gpui-base";
import {
  appHome,
  writeTextFile,
  spaces,
  panes,
  checking,
  nextCommand,
  run,
  props,
  theme,
  window,
  shared,
  layout,
  settings,
} from "herdr";
import { GoneTab } from "./gone-tab.js";
import { HIDDEN_WIDTH, HiddenTabs, hiddenHeight } from "./hidden.js";
import { LOOKS_MS, NOTICE_PX, StripNotice } from "./strip-notice.js";
import { keepBoxes } from "./shared/one-box.js";
import { restartWindow, restoreWindow } from "./shared/fresh-engine.js";
import { agentCard, cardFacts, saysMore } from "./shared/agent-card.js";
import { SPENT } from "./shared/spent.js";
import { SHOWN as DOC_SHOWN } from "./shared/doc-tab.js";
import { SHOWS } from "./shared/pages.js";
import { STOPPED, TAB_AGENTS, TAB_ASKS } from "./shared/home-data.js";
import { HoverCards } from "./shared/hover-card.js";
import {
  countPx,
  folderPath,
  liveTerminals,
  markedPicture,
  pinnedPicture,
  tabCount,
  tabFace,
  whereIn,
  worst,
} from "./shared/tab.js";
import { SEAM, SmallPins, TILED } from "./shared/small-pins.js";
import { TabAhead, leadOf } from "./shared/tab-ahead.js";
import { PinOrder, isPinned, pinnedFirst } from "./shared/tab-pins.js";
import { LOOK, closeHere } from "./shared/close-tab.js";
import { takeOver } from "./shared/carry-on.js";
import { ASKING, CloseAsk, asksAbout, lookFirst } from "./shared/close-check.js";
import { PASTE, pasteHere, rememberChat } from "./shared/paste.js";
import { named } from "./shared/counted.js";
import { COUNT, setCounting, startCounting } from "./shared/use-count.js";
import { count } from "./shared/format.js";
import { MOVES_TAB, OFF_ROW, OffRow, doJob, letGo, offRow, putBack, tabMenu, takeOff } from "./shared/beside.js";
import { edgePressed, edgeReleased } from "./shared/edges.js";
import { drawnPx, textPx } from "./shared/lines.js";
import { codeWords, codeWordsPx } from "./shared/code-font.js";
import { LISTENS, OWN_KEYS } from "./shared/own-keys.js";
import { lookForProjects, newSpace, newTab } from "./shared/new-terminal.js";
import { menuTall, openMenu } from "./shared/open-menu.js";
import { landingSlot } from "./shared/landing.js";
import {
  TEXT,
  ROW,
  ICON,
  PIN_TILE,
  WORDS_TALL,
  dress,
  isDark,
  liftedTab,
  lookOf,
  mix,
  nested,
  raised,
  seenOver,
  textStyle,
} from "./shared/look.js";
import { Motion, NO_FILL, isStill, lights, lit } from "./shared/motion.js";
import {
  BESIDE,
  GAP as NAV_GAP,
  TALL,
  foldNames,
  navButton,
  navCorner,
  navFace,
  navStop,
  onFill,
} from "./shared/nav-button.js";
import { NOTICES, notices, saysOf } from "./shared/notices.js";
import { leaveChange } from "./shared/open-changes.js";
import { keysFor } from "./shared/shortcut.js";
import { hear, tell, told } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { rename, renameHere } from "./shared/rename.js";
import { isCut, namePx, tabName } from "./shared/tab-name.js";
import { markFirst } from "./shared/program-mark.js";
import { CROSS_ROOM, besideCross, besideName } from "./shared/tab-cross.js";
import { dragCursor } from "./shared/drag-cursor.js";
import { TabDrag } from "./shared/tab-drag.js";
import { NARROW, TabStrip } from "./shared/tab-strip.js";

import { TAKING, agentsHere, hasStills, isTaking, takeStill, unsentStills } from "./shared/stills.js";
import { ANSWERS } from "./shared/doc-answers.js";
import { COMMENTS } from "./shared/doc-comments.js";
import { SIDEBAR, findNode, lightsRoom, rememberWidth, toggleSidebar } from "./shared/sidebar.js";
import { rowMark } from "./shared/work-states.js";
import { FRAME, ROUND, TOP_IN, TOP_ROW } from "./shared/folded.js";
import { ICON_GAP, LINE, blankLeft, blankRight } from "./shared/ink.js";

import { LIGHT, windowLight } from "./shared/window-light.js";
import { at as part, boxes, down } from "./shared/shapes.js";

const TAB_HEIGHT = 36; // Even, or its name is half a pixel off the ones beside it.
// Files and Changes at the row's end, and how wide each is, with its name or as an icon alone.
/** @type {[string, string, string][]} */
const PANEL_SIDES = [
    ["files", "Files", "mods/tc-docs/file.svg"],
    ["changes", "Changes", "mods/tc-docs/git-branch.svg"],
  ],
  // Beside what one holds, so that the last one's words end on the page's line where nothing is after it.
  SIDE_PAD = LINE - TOP_IN;
const sidePx = (/** @type {[string, string, string]} */ [, label], named) =>
  named ? 2 * SIDE_PAD + ICON - 1 + BESIDE + drawnPx(label, TEXT) : TALL;
// The free stretch that moves the window, about as wide as a tab so it's hit without aiming, and what's left of it where
// the row is too narrow for that, after one tab at `NARROW`, the button that lists them all and the panels' icons.
const GRAB = 120,
  GRAB_LEAST = 10;
// What the button that lists every tab has beside its words: its ends, its arrow, and room for the mark it can have.
const LIST = 64;
// What keeps a lit tab off its neighbors, and how much more there is before the first one and after the last.
const SIDE = 2,
  ENDS = 7;
// Between a tab's picture and its name.
const GAP = ICON_GAP;
const sidebarEdge = (sidebar) => (sidebar?.hidden ? 0 : (sidebar?.size?.px ?? 0));
// Where the first tab stands: as far from the page's side as from its top. Its picture is on the page's line, right over what the bar under it
// starts with (ink.js), and every other tab is made the same way.
const startPx = () => LINE - TOP_IN;
// Between our buttons and the window's own. The last of ours has no word, so any closer it reads as one of those.
const CLEAR = 14;
const UNZOOM = 12;
// A still takes about half a second. One that takes longer than this shows its button held down until it's there.
const SLOW_MS = 400,
  STILL = TALL + NAV_GAP;
// What it has beside its name: as much after it as before its picture, in every state. The last letter has a pixel of its own beside it.
const endPx = () => startPx() - 1;
const tailPx = (face, { zoomed }, squeeze) => (zoomed && !squeeze ? GAP + UNZOOM : 0) + countPx(face);
const around = (face, tab) => startPx() + (face.icon || face.state ? ICON + GAP : 0) + endOf(face, tab);
// What's after its name.
const endOf = (face, tab) => endPx() + tailPx(face, tab, false);
// What its name takes. HQ's tab and a pinned one stay open, so they have no × to make room for.
const namedPx = (face, end, size, isFirst) =>
  face.stays ? namePx(face.name, size) : besideName(face.name, end, size, isFirst ? FIRST_SPARE : undefined);
// The first tab's picture is on the page's line, so what a short name's × needs is all after the name, where more than this looks uneven.
const FIRST_SPARE = 4;
// The most of where a session works that's said, what's kept clear of it, and the button after it.
const WHERE_MOST = 340,
  SPACE = "\u00a0\u00a0",
  APART = 10,
  MORE = ROW + APART;
// With one space the sidebar has no list of them (tc-side/spaces.js), so where you work is only said here. With another computer it has, and the
// words are here too. The tabs leave this much for it,
// whatever it says and also beside a split, so none of them moves as you go from one to another. The three that show at the least come first.
const PLACE = 90;
// What a tab here shows. An agent's has its session's name alone, whichever of its two leads elsewhere: its picture is who it is, and the card on
// it has the animal's name (2026-12-29).
const faceIn = (tab, all, live) => {
  const face = tabFace(tab, all, live);
  face.name = face.task; // On the face itself, since a copy would read what its agent says.
  face.stays = face.hq || isPinned(tab.id);
  return face;
};
// Where a pinned one's name starts, and where the first of them stands, which has its picture on the page's line as any first tab does.
const PIN_NAMED = TILED + PIN_TILE + GAP,
  PIN_FIRST = LINE - TILED - (PIN_TILE - ICON) / 2;
const openTabs = (n) => count(n, "open tab");

const SIDEBAR_ICON = "mods/tc-docs/sidebar.svg";
// How large a tab's × is, and how far from its end, which is as far as from its top.
const CROSS = 22,
  BELOW = 4, // From the × to the edge of the row, which its question clears.
  CROSS_AT = (ROW - CROSS) / 2 + 1;
// Black or white text, whichever reads better on a program's background.
function inkOn(hex) {
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

function shownPanel(panel, body) {
  return panel && !panel.hidden ? (body?.active ?? null) : null;
}

function savedPanels() {
  try {
    const panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    if (panels && typeof panels === "object" && !Array.isArray(panels)) return panels;
  } catch {}
  return {};
}

export default class Tabs extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.notice = new StripNotice(this.motion);
    // Opened as the popup listing tabs scrolled out of view.
    if (props()?.hidden) {
      this.menu = new HiddenTabs(props().hidden, cx);
      return;
    }
    // Or as the one over the window that shows a tab off the row.
    if (props()?.offRow) {
      Object.assign(this, { closer: new CloseAsk(), strip: new TabStrip(), drag: { isOn: true, isUp: true } });
      this.menu = new OffRow(
        (t, look, id) => this.ghost(t, look, id),
        (id) => this.faceOf(id),
        cx,
      );
      return;
    }
    putBack(); // One dragged as this row was made anew has no press to end it.
    this.last = null; // The tab the last press was on.
    this.firstTab = null; // The one that stands where the page's own line is.
    this.twice = false; // Whether the last press on a × is the second of two on its tab.
    this.middle = null; // The tab the middle button went down on.
    this.closer = new CloseAsk();
    this.cards = new HoverCards();
    this.strip = new TabStrip();
    // A terminal is drawn in one go, unlike a long doc, so names wait for less. On film they came 0.2 s after the tab lit, and 0.4 with the docs' wait.
    this.pins = new SmallPins(this.strip, Infinity, { most: 160, calm: 1 });
    this.ahead = new TabAhead();
    this.pinOrder = new PinOrder();
    this.pinned = new Set(); // The ids of the pinned ones here.
    this.toKeep = null; // The tabs as last drawn, until Herdr was told of an order of ours.
    this.drag = new TabDrag(this.strip, {
      tall: TAB_HEIGHT,
      moves: (id, _place, order) => run("tab.move", { id, index: order.indexOf(id) + 1 }),
      apart: SEAM,
      // Among the pinned ones for one of those, and else after them.
      span: (id) => {
        const { ids } = this.drag,
          its = ids.filter((one) => one !== SEAM && this.pinned.has(one) === this.pinned.has(id));
        return [ids.indexOf(its[0]), ids.indexOf(its.at(-1))];
      },
      // Herdr doesn't say the pointer left a tab that's drawn anew somewhere else. It says so again for the one it's on now.
      shuffled: (ids) => {
        for (const id of ids) for (const part of ["tab", "close"]) this.motion.over.delete(`${part}-${id}`);
        this.cards.reset();
        for (const part of ["tab-", "close-"]) this.motion.tips?.forget(part);
      },
      off: {
        takes: ({ id, grab, far }, { position: at, bounds: row }) =>
          takeOff(id, { grab, look: this.lookOf({ id, active: false }), at, row, far }),
        back: putBack,
        drop: letGo,
      },
    });
    this.gone = new GoneTab(this.drag);
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    // Keep the edge that went with the row, even if the sidebar folds before the first measurement after an update.
    takeOver("the row of tabs", this, ["rowEdgeMoved"], ["rowWidth", "rowFrom", "rowInset", "rowScale"]);
    if (this.rowWidth !== undefined) this.rowFrom ??= sidebarEdge(findNode(layout(), SIDEBAR.id));
    startCounting(cx);
    lookForProjects().catch(() => {});
    // The keys that close, rename or make something, which ask as the × and a second press do, a paste a page passes on, and the
    // switch for counting what you use.
    if (!checking())
      cx.spawn(async (cx) => {
        for (;;) {
          const said = String(await nextCommand()).replace(`${LISTENS}.`, ""),
            command = OWN_KEYS[said];
          // win.mjs needs the actual row after layout, including zoom and pane gaps. Answer only in an
          // empty request file it created, and never let a missed shot interrupt the keyboard commands.
          const measure = /^measure=([a-f0-9]{32})$/.exec(said);
          if (measure) {
            const viewport = globalThis.window?.viewport_size?.(),
              sidebar = findNode(layout(), SIDEBAR.id),
              side = sidebar?.hidden ? 0 : sidebar?.size?.px * (settings().zoom ?? 1);
            writeTextFile(
              `${appHome()}/measure-${measure[1]}.json`,
              JSON.stringify({
                width: viewport?.width,
                height: viewport?.height,
                row: this.rowWidth,
                tabs: this.rowHeight,
                side,
              }),
              "",
            ).catch(() => {});
            continue;
          }
          // Not waited for, so a key pressed meanwhile is heard.
          if (said.startsWith(LOOK)) {
            lookFirst(said.slice(LOOK.length), cx.timer).catch((e) =>
              console.log(`tc-tabs: ${said} failed: ${e?.message ?? e}`),
            );
            continue;
          }
          // One Herdr refuses, as with no pane in front, mustn't end the loop that listens for the rest.
          try {
            if (command === "tab.new") newTab();
            else if (command === "space.new") newSpace();
            else if (command) (command.endsWith(".rename") ? renameHere : closeHere)(command);
            else if (said === "restart-window") await restartWindow(cx);
            else if (`${LISTENS}.${said}` === PASTE) pasteHere();
            else if (said === MOVES_TAB) doJob(cx);
            else if (/^still(?:=\d+)?$/.test(said)) this.still(cx, said.slice("still=".length));
            else if (said.startsWith(COUNT)) setCounting(said.slice(COUNT.length));
          } catch (e) {
            console.log(`tc-tabs: ${command ?? said} failed: ${e?.message ?? e}`);
          }
        }
      });
    if (checking()) return;
    hear(this, cx, [OFF_ROW], (cx) => {
      this.drag.emptied(cx, !offRow());
      cx.notify();
    });
    hear(this, cx, [NOTICES, DOC_SHOWN, SHOWS, LIGHT, ASKING, TAKING, COMMENTS, ANSWERS], (cx) => cx.notify());
    hear(this, cx, [TAB_AGENTS, SPENT], (cx) => this.cards.on && cx.notify());
    // Herdr can start this row before window() knows the platform.
    let opening = true;
    cx.timer.every(LOOKS_MS, (cx) => {
      if (opening && window()?.platform) {
        opening = false;
        restoreWindow().catch(() => console.log("tc-tabs: couldn't restore the window position after restart"));
      }
      this.notice.look(cx);
      this.drag.look(LOOKS_MS, cx);
      this.pins.look(cx);
      this.ahead.look();
      // After a draw and not in one, since it has Herdr move tabs.
      if (this.toKeep) this.pinOrder.keep(this.toKeep);
      this.toKeep = null;
    });
  }

  close() {
    keepBoxes(); // Whichever of ours Herdr tells as it closes.
    if (this.menu instanceof OffRow) this.menu.gone();
  }

  // ---- What Herdr's own row does

  savePanel(space, value) {
    const panels = savedPanels();
    if (checking() || panels[space] === value) return;
    localStorage.setItem("panels", JSON.stringify({ ...panels, [space]: value }));
  }

  showPanel(value, cx) {
    const pending = { want: value };
    this.pending = pending;
    // The commands and a reset can both land before the next paint.
    cx.timer.after(1000, (cx) => {
      if (this.pending !== pending) return;
      this.pending = null;
      cx.notify();
    });
    if (value) {
      run("layout.select", { stack: "panel-body", child: value });
      run("layout.show", { id: "panel" });
    } else {
      run("layout.hide", { id: "panel" });
    }
  }

  choosePanel(space, value, cx) {
    leaveChange(); // By hand, so Changes is on the session you're in again.
    if (space) this.savePanel(space.id, value);
    this.showPanel(value, cx);
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe,
      now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0)
      Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The first space follows the saved layout clicks. Only a space switch
  // restores a panel from the tab row's own store.
  syncPanel(space, panel, body, enabled, cx) {
    if (!space || !panel) return;
    const now = shownPanel(panel, body);
    const stored = savedPanels()[space.id];
    if (space.id !== this.space) {
      const switching = this.space !== undefined;
      this.space = space.id;
      this.pending = null;
      const want = enabled.includes(stored) ? stored : null;
      if (switching && want !== now) {
        this.showPanel(want, cx);
        return;
      }
    }
    if (this.pending && this.pending.want !== now) return;
    this.pending = null;
    // Keep choices for panels available in a different composition.
    if (now !== null || typeof stored !== "string" || enabled.includes(stored)) {
      this.savePanel(space.id, now);
    }
  }

  // ---- Drawing

  // A press doesn't start moving the window as one on the bare row does.
  down(cx) {
    cx.stop_propagation();
    this.last = null;
  }

  // Opens a menu that hangs under the button that was pressed, whose box is `under`, rather than over it at the pointer.
  hang(size, given, mod) {
    this.motion.over.clear(); // Herdr never says the pointer left what this covers, so it would stay lit after.
    openMenu(this.under, size, given, mod, { gap: 4 });
  }

  // A still to comment on, and from a failure's notice with what that said, by its id.
  still(cx, id = null) {
    const one = id && notices().find((notice) => String(notice.id) === id),
      { title, body } = one ? saysOf(one) : {};
    cx.spawn(() => takeStill(one ? [title, body].filter(Boolean).join("\n") : null));
    cx.timer.after(SLOW_MS, (cx) => cx.notify());
  }
  button(t, id, icon, label, action, { size = ROW, round = false, keys = [] } = {}) {
    const el = lit(t, id, div(), { radius: round ? size / 2 : lookOf(t).corner })
      .size(size)
      .flex_none()
      .flex()
      .items_center()
      .justify_center()
      .when(round, (el) => el.bg(t.raised))
      .text_color(t.muted)
      .hover((s) => s.text_color(t.foreground))
      .cursor_pointer()
      .accessibility_label(label)
      .on_mouse_down("left", (e, cx) => {
        this.down(cx);
        this.under = e.bounds;
      })
      .on_click(action)
      .child(icon);
    return el.map(tipOn(t, id, { title: label, keys }));
  }

  // What resting on a tab opens: its agent's card. The sidebar works out what an agent is for and how far it
  // got, so it's asked as the first card is about to open. One that's up before it answers keeps to what the tab knows. Where that's only the
  // name and the state the tab shows, and all of the name (`isWhole`), there's no card, and it comes with the answer.
  cardFor(t, id, { state, about: { agent, others } }, isWhole) {
    if (this.cards.live(id) && this.cards.openingOf(id) !== null) this.wantCards(true);
    // A split tab can change which agent it marks while the same card stays open.
    const found = [...(told(TAB_AGENTS) ?? []), ...(told(STOPPED) ?? [])].find((one) => one.address === agent.address),
      note = others.length ? `Also here: ${others.join(", ")}` : null,
      factsOf = (one) => ({ ...cardFacts(t, one, undefined, this.cards.moving(id)), note }),
      own = { ...agent, state: state ?? "idle" };
    if (isWhole && !saysMore(factsOf(found ?? own))) return null;
    const opened = this.cards.asOpened(id, agent.address, { known: Boolean(found), doc: found?.doc ?? null });
    return agentCard(t, {
      ...factsOf(opened.known && found ? found : own),
      doc: opened.doc,
      leaving: (cx) => this.cards.hide(cx),
    });
  }
  wantCards(on) {
    if ((told(TAB_ASKS) ?? null) !== on) tell(TAB_ASKS, on, { quiet: true });
  }

  // Where the one session in the tab works, and the button for what else the strip over it has in a split. The words can be dragged as the
  // bare row can. `room` is what's left beside the tabs: first the folder goes, then the branch, then the button. Where room is `kept` for them,
  // a long branch says its own part, after who it's by, and is cut only when that's too long too.
  strap(t, pane, name, room, kept) {
    const words = whereIn(pane, name),
      wide = (some) => codeWordsPx(some.join(SPACE)),
      most = Math.min(WHERE_MOST, room - MORE - APART),
      own = words.slice(-1).map((one) => one.split("/").pop() || one),
      fit = [words, words.slice(-1), ...(kept ? [own] : [])].find((some) => some.length && wide(some) <= most),
      isTrimmed = !fit && kept && own.length > 0 && most >= 60,
      says = fit ?? (isTrimmed ? own : []),
      open = (at, gap) => {
        this.motion.over.clear(); // As in `hang`.
        openMenu(
          at,
          { width: 210, height: menuTall(pane.branch ? 4 : 3) },
          { tab: "strap", target: { pane: pane.pane } },
          undefined,
          {
            gap,
          },
        );
      };
    if (room < MORE) return null;
    return h_flex()
      .id("strap")
      .h(TAB_HEIGHT)
      .self_end()
      .flex_none()
      .items_center()
      .gap(6)
      .mr(APART - 2)
      .on_mouse_down("right", (e, cx) => {
        cx.stop_propagation();
        open(e.position);
      })
      .when(says.length > 0, (el) =>
        el.child(
          h_flex()
            .id("where")
            .flex_none()
            .text_color(t.dim)
            .map(codeWords(1 / (settings().zoom ?? 1))) // On the line the words of Files and Changes stand on.
            // The branch is what tells two sessions on one project apart, so it's as bright as the buttons beside it.
            .children(
              says.map((one, i) =>
                (isTrimmed ? div().id("where-cut").max_w(most).truncate() : div())
                  .when(Boolean(pane.branch) && i === says.length - 1, (el) => el.text_color(t.muted))
                  .child(i < says.length - 1 ? `${one}${SPACE}` : one),
              ),
            )
            .map(
              tipOn(t, "where", {
                title: folderPath(pane.cwd),
                under: says.includes(pane.branch) ? null : pane.branch,
              }),
            ),
        ),
      )
      .child(
        this.button(t, "more", svg("mods/tc-docs/ellipsis.svg").size(ICON), "Split, or copy its folder", () =>
          open(this.under, 4),
        ),
      );
  }

  // The × under the pointer, at the tab's end.
  ending(t, tab, { open, sheet }, ink, shown) {
    const { faint } = lookOf(t),
      looks = this.closer.isLooking(tab.id),
      isOn = looks || asksAbout(tab.id);
    return div()
      .id(`ending-${tab.id}`)
      .absolute()
      .top((ROW - CROSS) / 2)
      .right(CROSS_AT)
      .opacity(shown ? 1 : 0)
      .child(
        lit(t, `close-${tab.id}`, div(), { radius: nested(navCorner(), (ROW - CROSS) / 2) })
          .size(CROSS)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .cursor_pointer()
          .accessibility_label("Close tab")
          .map(
            tipOn(
              t,
              `close-${tab.id}`,
              this.drag.isOn ? null : looks ? "Checking…" : { title: "Close tab", keys: keysFor("tab.close") },
            ),
          )
          .when(isOn, (el) => el.bg(open && sheet ? mix(sheet.color, sheet.ink, 0.12) : t.selected))
          // The second press of two on a mark, which opened the tab and brought the × up under the pointer, closes nothing. The
          // first can have taken the mark away, so it goes by what that one was on.
          .map((el) =>
            this.strip.cross.button(
              tab.id,
              el,
              (e, cx) => {
                const twice = (this.twice = e.click_count > 1 && this.last === tab.id);
                this.under = e.bounds;
                this.down(cx);
                if (twice) this.last = tab.id;
              },
              (_e, cx) => {
                if (this.twice) return;
                // Clear of the row's own edge, as a tab's card is, and out to the tab's right edge, which the question lines up with.
                const clear = this.under && {
                  ...this.under,
                  width: this.under.width + CROSS_AT * (settings().zoom ?? 1),
                  height: this.under.height + BELOW,
                };
                this.closer.press("tab", tab.id, clear, cx, (cx) => {
                  this.cards.hide(cx); // It would lie over the question.
                  this.motion.over.clear(); // As in `hang`.
                  this.motion.tips?.forget(`close-${tab.id}`);
                });
                if (this.closer.isLooking(tab.id)) this.motion.tips?.now(`close-${tab.id}`, this.under, cx);
                cx.notify();
              },
            ),
          )
          .child(
            svg("mods/tc-docs/x.svg")
              .size(12)
              .text_color(
                isOn || this.motion.has(`close-${tab.id}`)
                  ? open
                    ? ink
                    : t.foreground
                  : open && sheet
                    ? mix(sheet.color, sheet.ink, 0.78)
                    : open
                      ? faint
                      : t.dim,
              ),
          ),
      );
  }

  labelsOf(id) {
    return this.pins?.takes.has(id) ? this.pins.names : this.strip.labels;
  }
  roomFor(tab, face, { open, squeeze, wide, pin = null, gone = null }, lifted = false) {
    const pad = squeeze ? 4 : startPx(),
      left = pin ? PIN_NAMED : pad + (face.icon || face.state ? ICON + (squeeze ? 4 : GAP) : 0),
      end = (squeeze ? pad : endPx()) + tailPx(face, tab, squeeze),
      most = wide - left - end,
      size = this.labelsOf(tab.id).size(tab.id, face.name),
      { least, cross } = face.stays ? { least: most, cross: false } : besideCross(most, end),
      over = asksAbout(tab.id) || this.motion.has(`tab-${tab.id}`) || this.motion.has(`close-${tab.id}`),
      shown = gone ? gone.shown : !lifted && this.strip.cross.show(tab.id, over, cross && !this.drag.isOn);
    return {
      pad,
      most,
      least,
      cross,
      shown,
      size,
      room: shown ? least : most,
      wants: namedPx(face, end, size, tab.id === this.firstTab),
    };
  }

  // A tab as the row has it and, `lifted`, as it is under the pointer. One that closed is `gone`, and has what it showed then: { shown, over }.
  tab(t, tab, face, look, lifted = false) {
    const { open, sheet, squeeze, wide, names, pin = null, words = null, gone = null } = look,
      {
        rim,
        tab: { tall, icon, over },
      } = lookOf(t),
      round = navCorner(),
      needs = !open && !lifted && face.state === "blocked",
      ink = open ? (sheet?.ink ?? t.foreground) : lifted || needs ? t.foreground : t.muted;
    const { pad, most, least, room, shown, cross, size, wants } = this.roomFor(
      tab,
      face,
      { open, squeeze, wide: words ?? wide, pin: pin && "named", gone },
      lifted,
    );
    const flat = !lifted && !gone,
      fill = open
        ? (sheet?.color ?? (isDark(t) && lifted ? t.background : onFill(t)))
        : lifted
          ? liftedTab(t)
          : NO_FILL,
      asked = !open && flat && asksAbout(tab.id),
      lights_up = asked || (!open && (gone ? gone.over : !lifted && this.motion.has(`tab-${tab.id}`))),
      // What shows through around a mark on its picture.
      ground = [fill, lights_up ? over : NO_FILL].reduce(seenOver, t.background);
    const small = pin === "small", // Its tile alone.
      still = Boolean(gone) || (!lifted && this.drag.isUp),
      pic = pin ? pinnedPicture(t, face, ink, ground, { small, still }) : markedPicture(t, face, ink, ground, still),
      // Tabs come in steps of 4px. A pixel of what that adds goes before the name, so its two ends stay alike.
      spare = Math.min(1, Math.max(0, Math.floor((most - wants) / 2))),
      full = !open && tall === TAB_HEIGHT,
      // The room a name of a letter or two gets for its × is half before the picture, so its fill has two even ends.
      half =
        !squeeze && !face.stays && tab.id !== this.firstTab
          ? Math.max(0, Math.floor((wants - namePx(face.name, size)) / 2))
          : 0;
    const beside = (el) =>
      el
        .child(
          // What follows a name of a few letters stays right after it, and the room for the × is past both.
          tabName(
            div()
              .flex_1()
              .min_w(0)
              .when(most > namePx(face.name, size), (el) => el.max_w(namePx(face.name, size))),
            face.name,
            room - (shown ? 0 : spare),
            size,
            { names, least, most },
          ),
        )
        .when(!squeeze && Boolean(tab.zoomed) && !shown, (el) =>
          el.child(svg("mods/tc-docs/minimize-2.svg").size(UNZOOM).ml(GAP).flex_none().text_color(t.picked)),
        )
        .children(shown ? [] : [tabCount(t, face)].filter(Boolean));
    return (
      (
        pin && !lifted
          ? this.drag.sized(h_flex().id(`tab-${tab.id}`).overflow_hidden(), tab.id, wide, 2 * SIDE)
          : flat && this.drag.isMoving
            ? this.drag.sized(
                h_flex()
                  .id(`tab-${tab.id}`)
                  .when(this.drag.resizes(tab.id), (el) => el.overflow_hidden()),
                tab.id,
                wide,
                2 * SIDE,
              )
            : this.strip.sized(h_flex().id(`${gone ? "gone" : "tab"}-${tab.id}`), wide)
      )
        .relative()
        .cursor_pointer()
        .items_center()
        .flex_none()
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .text_color(ink)
        .map(textStyle.name)
        .h(open ? ROW : tall)
        .pl(pin ? TILED : pad + half)
        .pr(small ? 0 : shown ? CROSS_ROOM : squeeze ? pad : endPx())
        .when(full, (el) => el.rounded_t(round))
        .when(!full, (el) => el.rounded(round))
        .accessibility_label(face.name)
        .when(open, (el) => el.bg(fill))
        .when(asked || (!open && Boolean(gone?.over)), (el) => el.bg(over).text_color(t.foreground))
        // The open one stays as it is under the pointer, which only brings its × up.
        .when(flat && !this.drag.isOn, (el) =>
          el
            .map(lights(t, `tab-${tab.id}`, { radius: round, color: open ? NO_FILL : over }))
            .when(!open, (el) => el.hover((s) => s.text_color(t.foreground))),
        )
        // Off the row, it has the surface and the edge of everything that floats.
        .when(!open && lifted, (el) =>
          el
            .bg(liftedTab(t))
            .map(raised.tip)
            .child(div().absolute().inset_0().rounded(round).border_1().border_color(rim)),
        )
        .when(Boolean(pic), (el) =>
          el.child(
            div()
              .flex_none()
              .mr((squeeze ? 4 : GAP) + spare)
              .opacity(open || lifted || needs ? 1 : icon)
              .map(pin ? (el) => el : markFirst(face))
              .child(pic),
          ),
        )
        .map((el) =>
          pin && !lifted
            ? words
              ? el.child(beside(this.pins.beside(h_flex(), tab.id, words - PIN_NAMED - spare - endPx())))
              : el
            : small
              ? el
              : beside(el),
        )
        // Its × stays on it as it goes, though nothing hears it, or it would blink out a moment before the next one's comes.
        .when(Boolean(gone?.shown), (el) =>
          el.child(
            div()
              .absolute()
              .top((ROW - CROSS) / 2)
              .right(CROSS_AT)
              .size(CROSS)
              .flex()
              .items_center()
              .justify_center()
              .child(
                svg("mods/tc-docs/x.svg")
                  .size(12)
                  .text_color(open ? ink : t.foreground),
              ),
          ),
        )
        .when(cross && flat, (el) => el.child(this.ending(t, tab, { open, sheet }, ink, shown)))
    );
  }

  // One off the row, or nothing once it has closed.
  tabOf(id) {
    return spaces()
      .flatMap((space) => space.tabs)
      .find((one) => one.id === id);
  }
  faceOf(id) {
    const tab = this.tabOf(id);
    return tab ? faceIn(tab, panes(), liveTerminals()) : null;
  }
  ghost(t, look, id) {
    const tab = (this.held = this.tabOf(id) ?? this.held); // It's gone once its pane is there, a moment before this is.
    return tab ? this.tab(t, tab, (this.wore = this.faceOf(id) ?? this.wore), look, true) : div();
  }

  // A tab in its room.
  slot(el) {
    return h_flex().relative().h(TAB_HEIGHT).items_center().flex_none().px(SIDE).child(el);
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx));
    if (this.menu) return this.menu.render(t);
    const space = spaces().find((p) => p.active);
    const arranged = pinnedFirst(this.ahead.over(space?.tabs ?? [], "id", "active")),
      shown = this.drag.inOrder(arranged.tabs);
    this.pinned = new Set(arranged.tabs.slice(0, arranged.many).map(({ id }) => id));
    this.toKeep = space && !checking() && !this.drag.press && !this.drag.sent ? space.tabs : null;
    const active = shown.findIndex((tab) => tab.active);
    const selected = shown[active]?.id;
    const allPanes = panes(),
      live = liveTerminals();
    rememberChat();
    const root = layout(),
      sidebar = findNode(root, SIDEBAR.id),
      w = window(),
      zoom = settings().zoom;
    rememberWidth(root, sidebar);
    // With the sidebar gone, panes that stand apart would touch the window's edge: they get the same margin as on the right.
    const leftMargin = findNode(root, "sheet-left-margin"),
      lone = Boolean(sidebar?.hidden);
    if (leftMargin && Boolean(leftMargin.hidden) === lone)
      run(lone ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const from = sidebarEdge(sidebar);
    const lightsPadding = Math.max(0, lightsRoom(root) - from);
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    const windows = w?.platform === "windows";
    // The new edge can arrive a draw before the new size, or at the end of a native drag, after
    // the row already fits it. In the latter case subtracting the edge change again would overshoot.
    // Keep projecting even on a reversal to the starting edge. The last measurement can be
    // from halfway through the drag, and the measurement command still needs that actual size.
    if (from !== this.rowFrom) this.rowEdgeMoved = true;
    let rowWidth = (this.rowWidth ?? Infinity) / zoom;
    if (from > 0 && this.rowFrom > 0 && this.rowEdgeMoved) {
      const viewport = globalThis.window?.viewport_size?.().width;
      rowWidth = Math.max(
        0,
        viewport !== undefined && this.rowScale === zoom && this.rowInset !== undefined
          ? (viewport - this.rowInset) / zoom - from
          : rowWidth + this.rowFrom - from,
      );
    }
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + CLEAR : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const compact = rowWidth - Math.max(11, lightsPadding) - 12 - captions - STILL - restore - 28 < 90;
    // With the sidebar there, nothing is before the first tab, and it stands where the pane does.
    const first = Boolean(shown.length) && !restore && !lightsPadding;
    const sheetAt = lone ? FRAME : 0, // Where the page's sheet starts.
      left = first
        ? 0
        : Math.max(compact ? 4 : sheetAt + LINE - (ROW - ICON) / 2 - blankLeft(SIDEBAR_ICON), lightsPadding);
    this.firstTab = first ? arranged.tabs[0]?.id : null; // As it was before a drag, so none changes its width as another passes it.
    // The square fills its frame, where the line and the cross leave room around them, so it's drawn smaller to be as big as they look.
    const windowIcon = windows && !compact ? 16 : 14,
      caption = { size: compact ? 20 : windows ? 28 : 22, round: !windows };
    // What's last in it ends on the page's line too, by its ink.
    const lastIn =
        LINE -
        (w?.buttons
          ? (caption.size - windowIcon) / 2 + blankRight("mods/tc-docs/x.svg", windowIcon)
          : (TALL - ICON) / 2 + blankRight("mods/tc-docs/message-area.svg", ICON)), // The still's button, with no window's own.
      right = FRAME + (compact ? 4 : lastIn);
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    const allRoom = rowWidth - left - right - restore - captionWidth - STILL - 28;
    // Keep room for the active tab before giving any of it to the panels.
    const mySides = PANEL_SIDES.filter(([id]) => enabled.includes(id)),
      sidesPx = (named) => mySides.reduce((sum, side) => sum + sidePx(side, named) + NAV_GAP, 0);
    const panelWidths = sidesPx(true),
      iconWidths = sidesPx(false);
    const gap = 2 * SIDE,
      ends = compact || !shown.length ? 0 : ENDS,
      // What's left for tabs at the most, by which the pinned ones show small or not at all.
      pinRoom = allRoom - iconWidths - 2 * ends - (this.notice.one ? ROW : GRAB_LEAST);
    const faces = new Map(shown.map((tab) => [tab.id, faceIn(tab, allPanes, live)]));
    this.strip.labels.inFont(t);
    this.pins.names.inFont(t);
    const nameWants = (tab) => {
        const face = faces.get(tab.id);
        return namedPx(face, endOf(face, tab), this.labelsOf(tab.id).size(tab.id, face.name), tab.id === this.firstTab);
      },
      wantOf = (tab) => around(faces.get(tab.id), tab) + nameWants(tab),
      leads = shown.slice(0, this.pinned.size),
      pinsNow = this.pins.share(
        leads.map((tab) => ({
          key: tab.id,
          on: tab.active,
          want: PIN_NAMED + nameWants(tab) + endOf(faces.get(tab.id), tab) + gap,
        })),
        shown.slice(leads.length).map((tab) => wantOf(tab) + gap),
        pinRoom,
        { gap },
        cx,
      ),
      pins = pinsNow ? leads : [],
      others = shown.slice(pins.length),
      pinTakes = new Map(pins.map(({ id }, i) => [id, pinsNow.takes[i]])),
      seam = pinsNow?.seam ?? 0,
      pinPx = [...pinTakes.values(), seam].reduce((sum, one) => sum + one, 0);
    for (const { id } of pins) this.strip.left(id);
    // What there is before the first tab's own room. Less than none on a card, whose edge that room would be 2px inside of.
    const lead = first ? (pins.length ? PIN_FIRST : TOP_IN) - SIDE : ends,
      outside = lead + pinPx + ends;
    // The button that lists every tab, which goes only once the open one would have less than its least.
    const button = LIST + textPx(`${shown.length} of ${shown.length}`, TEXT),
      listRoom = shown.length > 1 ? button : 0;
    // What the tabs need before anything else takes room: the open one at its narrowest, and with it the button or a second tab.
    const least = NARROW + outside,
      both = least + (listRoom && Math.max(listRoom, NARROW));
    // Between + and the panels, which lose their words before it gets any narrower.
    // A notice's mark fits in it, however narrow the row is.
    const grabLeast = this.notice.one ? ROW : GRAB_LEAST,
      grab = compact && !this.notice.one ? 0 : Math.max(grabLeast, Math.min(GRAB, allRoom - both - iconWidths)),
      tabRoom = allRoom - grab;
    const panelLabels = tabRoom >= both + panelWidths;
    const panelIcons = panelLabels || tabRoom >= least + iconWidths;
    // The tabs get the names' room once those have faded, or they'd be over each other on the way. Not where the list's button would go for it.
    const goes = this.motion.aside("panel-room", panelLabels, "row") && !panelLabels && !isStill();
    const panelsKeep = panelLabels || (goes && tabRoom >= least + listRoom + panelWidths),
      forTabs = tabRoom - (panelsKeep ? panelWidths : panelIcons ? iconWidths : 0),
      isOnlySpace = spaces().length < 2,
      place =
        isOnlySpace && panelLabels ? Math.max(0, Math.min(PLACE, forTabs - outside - button - 3 * (NARROW + gap))) : 0,
      tabWidth = forTabs - place;

    // A full-screen program that paints its own background (black, say) fills the sheet under the
    // active tab: the tab takes that color too, so you see they're one.
    const onSheet = allPanes.filter((p) => p.tab === selected);
    const sheetColor =
      (onSheet.find((p) => p.zoomed) ?? (onSheet.length === 1 ? onSheet[0] : null))?.program_background ?? null;
    const sheet = sheetColor && { color: sheetColor, ink: inkOn(sheetColor) };
    const alone = onSheet.length === 1 ? onSheet[0] : null;
    const listed = tabWidth - button >= least,
      names = shown.map((tab) => faces.get(tab.id).name);
    const wants = (tab) => {
      const { name, settled, stays } = faces.get(tab.id);
      return { id: tab.id, name, settled, want: wantOf(tab), stays };
    };
    this.strip.fit(
      others.map(wants),
      tabWidth - outside - gap,
      {
        of: `${space?.id}|${rowWidth}`,
        open: this.drag.isUp ? null : (others.find(({ id }) => id === selected)?.id ?? null),
        gap,
        button: listed ? button : 0,
      },
      cx,
    );
    // One you leave keeps its name while the pointer is on the row.
    if (pins.some((tab) => this.pins.named.has(tab.id) && !tab.active)) this.strip.waits = true;
    const { fits, shown: tabsPx } = this.strip;
    const inSight = (tab) => pinTakes.has(tab.id) || this.strip.shows(others.indexOf(tab));
    const lookFor = ({ id, active: open }) => {
      if (pinTakes.has(id)) {
        const pin = this.pins.named.has(id) ? "named" : "small";
        const words = this.pins.words.has(id) ? this.pins.words.get(id) - gap : null; // As wide as it is, or is to be, with its words.
        return { names, open, sheet: open && sheet, wide: pinTakes.get(id) - gap, squeeze: false, pin, words };
      }
      const wide = this.strip.wide(id);
      return { names, open, sheet: open && sheet, wide, squeeze: wide < NARROW - 14 && this.strip.cuts(id) };
    };
    this.lookOf = lookFor;
    // A card goes when the row starts to move, and when its tab goes or has no more to say, like an agent's that ended.
    // Herdr says of neither that the pointer left.
    const off = Boolean(this.strip.moving) && !this.wasMoving;
    this.wasMoving = Boolean(this.strip.moving);
    if (this.cards.on && (off || !faces.get(this.cards.on.slice("card-".length))?.about)) this.cards.reset();
    const ids = shown.map((tab) => tab.id);
    this.drag.lay(
      [...pinTakes.keys(), ...(pins.length ? [SEAM] : []), ...others.map(({ id }) => id)],
      new Map([...pinTakes, [SEAM, seam], ...this.strip.last.takes]),
      cx,
      pins.length && pins.length + 1,
    );
    const drag = this.drag.isOn,
      away = offRow()?.shows ? offRow().id : null,
      up = this.drag.up?.id === away ? null : this.drag.up,
      hasLeft = (id) => up?.id === id || away === id;

    // As each tab in the strip looks now, for the moment after it closes. One held or off the row has left its room already.
    this.gone.drawn(
      space?.id,
      others
        .filter((tab) => inSight(tab) && !hasLeft(tab.id))
        .map((tab) => {
          const look = lookFor(tab),
            face = faces.get(tab.id),
            over = this.motion.has(`tab-${tab.id}`) || this.motion.has(`close-${tab.id}`),
            shown = this.roomFor(tab, face, look).shown;
          return {
            id: tab.id,
            draws: () => this.slot(this.tab(t, tab, face, { ...look, gone: { over, shown } })),
          };
        }),
      (id) => Boolean(this.tabOf(id)),
      pinPx,
    );

    const item = (tab) => {
      const look = lookFor(tab),
        face = faces.get(tab.id),
        id = tab.id;
      // A name that fits and has nothing to add needs no tooltip, and one with a card has that.
      const onClose = this.closer.isLooking(id) || this.motion.has(`close-${id}`), // Its × says what it does.
        isCutHere = () =>
          look.squeeze ||
          look.pin === "small" ||
          isCut(face.name, this.roomFor(tab, face, look).room, this.labelsOf(id).size(id, face.name)),
        says =
          drag || onClose || face.about
            ? null
            : isCutHere() || face.state || face.asks || face.others.length
              ? face.says
              : null;
      const el = this.tab(t, tab, face, look)
        .when(!drag, (el) => el.on_mouse_move((_e, cx) => this.strip.onTab(`tab-${id}`, this.motion, cx)))
        .on_mouse_down("left", (e, cx) => {
          // Both on this one, not the first on the × of one that has closed.
          const twice = e.click_count === 2 && this.last === id;
          this.slid = e.click_count > 1 && this.last !== id; // The second press of two, on a tab that came under the pointer after the first.
          this.cards.hide(cx);
          this.down(cx);
          this.last = id;
          if (twice) {
            this.strip.covered(this.motion, cx);
            rename("tab", id);
          } else this.drag.pressed(e, id);
        })
        .on_mouse_up("left", (_e, cx) => {
          if (!this.drag.isClick(id) || this.slid) return;
          // The tab lights at once. The rest waits for nothing, or what you type after the press would go to the tab before, so names move once that is drawn.
          if (tab.active) run("tab.select", { id });
          else this.ahead.go(id, () => run("tab.select", { id }), leadOf(false), cx);
        })
        // Pressed and let go on the same tab, as a browser has it, so a slip off it closes nothing.
        .on_mouse_down("middle", (e, cx) => {
          this.cards.hide(cx);
          this.down(cx);
          this.middle = id;
          // As low as the one its × opens, and on the same edge of the tab.
          this.under = e.bounds && {
            ...e.bounds,
            height: e.bounds.height - (ROW - CROSS) / 2 + BELOW,
          };
        })
        .on_mouse_up("middle", (_e, cx) => {
          cx.stop_propagation();
          if (this.middle === id)
            this.closer.middle(id, this.under, cx, (cx) => {
              this.cards.hide(cx); // As under a ×.
              this.motion.over.clear();
              this.motion.tips?.forget(`tab-${id}`);
            });
          this.middle = null;
        })
        .on_mouse_down("right", (e, cx) => {
          this.cards.hide(cx);
          this.down(cx);
          this.strip.covered(this.motion, cx);
          openMenu(e?.position, tabMenu(id), { tab: "tab", target: { id } });
        });
      const card = `card-${id}`,
        nth = ids.indexOf(id) + 1,
        tipped = el.map(tipOn(t, `tab-${id}`, says && { ...says, keys: keysFor("tab.select", nth) }));
      const inside = this.slot(
        face.about
          ? this.cards.card(
              card,
              t,
              tipped,
              drag || onClose || this.strip.moving ? null : () => this.cardFor(t, card, face, !isCutHere()),
              { below: true, fits: true, lights: `tab-${id}` },
            )
          : tipped,
      );
      return (
        this.drag
          .slot(id)
          .map((el) => this.labelsOf(id).measure(el, id, face.name, textStyle.name))
          .map((el) =>
            !look.pin && this.drag.isMoving
              ? this.drag.sized(el, id, look.wide + gap)
              : (look.pin ? this.pins : this.strip).sized(el, look.wide + gap),
          )
          .when(
            !this.strip.moving && !this.pins.isMoving && !this.drag.isMoving && !inSight(tab) && !hasLeft(id),
            (el) => el.invisible(),
          )
          // The dragged one leaves its room behind, which is the gap it would fill, with a soft slot to say so.
          .child(
            hasLeft(id)
              ? div()
                  .relative()
                  .child(inside.opacity(0))
                  .child(
                    landingSlot(t, navCorner())
                      .top((TAB_HEIGHT - ROW) / 2)
                      .left(SIDE)
                      .right(SIDE)
                      .h(ROW),
                  )
              : inside,
          )
      );
    };
    // Last in the strip, so it's over the ones it passes.
    const lifted = (tab) =>
      this.drag
        .lifted()
        .bottom(0)
        .child(this.slot(this.tab(t, tab, faces.get(tab.id), lookFor(tab), true)));

    if (!this.cards.live(this.cards.on)) this.wantCards(null);
    // Lists every tab, and has the mark of the worst one out of view. While that one needs you it says how many do.
    const list = () => {
      const away = shown.filter((tab) => !tab.active && !inSight(tab)),
        state = worst(away.map((tab) => faces.get(tab.id).state)),
        red = state === "blocked";
      const needs = red ? shown.filter((tab) => !tab.active && faces.get(tab.id).state === "blocked").length : 0,
        label = [openTabs(shown.length), needs && count(needs, "needs you", "need you")].filter(Boolean).join(", ");
      const el = lit(t, "tab-list", h_flex(), { radius: navCorner() })
        .h(ROW)
        .min_w(button - 4)
        .px(8)
        .gap(6)
        .items_center()
        .justify_center()
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .map(textStyle.label)
        .text_color(red ? t.foreground : t.muted)

        .hover((s) => s.text_color(t.foreground))
        .cursor_pointer()
        .accessibility_label(label)
        .on_mouse_down("left", (e, cx) => {
          this.down(cx);
          this.under = e.bounds;
        })
        .on_click(() =>
          this.hang({ width: HIDDEN_WIDTH, height: hiddenHeight(shown.length) }, { hidden: ids }, "tc-tabs"),
        )
        .when(red || state === "wrong", (el) => el.child(rowMark(t, state)))
        .child(red ? `${needs} of ${shown.length}` : String(shown.length))
        .child(svg("mods/tc-docs/chevron-down.svg").size(12));
      return (
        div()
          .h(TAB_HEIGHT)
          .self_end()

          .flex_none()
          .flex()
          .items_center()
          // As far from the last tab as two tabs are, which leaves the box as much past it as over it.
          .ml(SIDE)
          .mr(4 - SIDE)
          .child(el.map(tipOn(t, "tab-list", label)))
      );
    };
    const panel = findNode(root, "panel"),
      body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    // What's left between + and the panels, past the stretch that moves the window. In a row that goes sideways it's the same however wide the
    // tabs in sight are, or what's said there would come and go with a turn of the wheel.
    const tabsWide = (fits ? tabsPx : this.strip.seen) + outside + (fits || !listed ? 0 : button),
      rest = tabWidth + place - tabsWide,
      labelled = panelLabels && !(this.notice.one && rest + grab < NOTICE_PX),
      strapped = Boolean(alone?.terminal) && panelLabels,
      noticeRoom =
        rest + grab + (panelLabels && !labelled ? panelWidths - iconWidths : 0) - (strapped ? MORE : 0) - 2 * APART,
      // What follows it in the row, up to the window's side, which its card lines up with.
      after =
        2 * APART + (strapped ? MORE : 0) + (panelLabels || panelIcons ? sidesPx(labelled) : 0) + STILL + captions,
      notice = this.notice.draw(t, noticeRoom, { end: after, top: (findNode(root, "tabs")?.size?.px ?? 46) + 4 });
    const sides = panelIcons ? mySides : [],
      openSide = sides.findIndex(([id]) => panel && !panel.hidden && body?.active === id);
    // On their way to icons they take the names' room for a moment. Where a big step took that from the row, the window's buttons would be pushed out of it.
    const spare = rest + grab - Math.min(grab, grabLeast) + (panelsKeep ? panelWidths - iconWidths : 0),
      tight = !labelled && spare < panelWidths - iconWidths;
    const { fades, moves } = foldNames(this.motion, "panel-names", labelled, undefined, tight);
    const panelButton = (side) => {
      const [name, label, icon] = side,
        id = `panel-${name}`,
        on = sides[openSide]?.[0] === name,
        width = sidePx(side, labelled),
        press = (cx) => this.choosePanel(space, on ? null : name, cx);
      return div()
        .relative()
        .flex_none()
        .child(navStop(t, id, div().absolute().inset_0(), { label, press }))
        .child(
          navButton(t, id, { width, on, moves, down: (_button, _e, cx) => this.down(cx) })
            .when(!labelled && Boolean(fades), (el) => el.overflow_hidden())
            .accessibility_label(label)
            .on_click((_e, cx) => press(cx))
            .child(
              navFace(t, id, {
                icon,
                name: label,
                left: labelled ? SIDE_PAD - 1 : (width - ICON) / 2,
                named: labelled,
                fades,
                moves,
              }),
            )
            .map(tipOn(t, id, labelled || fades ? null : label)), // Not while its name still fades.
        );
    };
    const waiting = unsentStills(),
      stillPress = (cx) => this.still(cx),
      stillLabel = "Comment on this window";
    const stillButton = () =>
      div()
        .relative()
        .flex_none()
        .child(navStop(t, "still", div().absolute().inset_0(), { label: stillLabel, press: stillPress }))
        .child(
          navButton(t, "still", {
            width: TALL,
            on: isTaking(SLOW_MS),
            down: (button, e, cx) => {
              this.down(cx);
              if (button !== "right") return;
              this.under = e.bounds;
              this.hang({ width: 250, height: menuTall(agentsHere().length + 2) }, { tab: "stills" });
            },
          })
            .accessibility_label(stillLabel)
            .on_click((_e, cx) => stillPress(cx))
            .when(waiting > 0, (el) => el.text_color(t.focus))
            .child(
              navFace(t, "still", {
                icon: `mods/tc-docs/message-area${waiting ? "-fill" : ""}.svg`,
                name: stillLabel,
                left: (TALL - ICON) / 2,
                fades: null,
              }),
            )
            .map(
              tipOn(t, "still", {
                title: stillLabel,
                under: [
                  waiting && `${count(waiting, "comment")} not sent yet`,
                  hasStills() && "Right-click for your earlier ones",
                ].filter(Boolean),
              }),
            ),
        );
    // Its button stays however many tabs there are, on room lent by the stretch beside it, and only its words give way to a notice.
    // With one space its words get that too, since they move the window as well when dragged.
    const lent = Math.max(0, Math.min((place ? WHERE_MOST : 0) + MORE - rest, grab - grabLeast));
    // Its words are back beside a notice that leaves room for both, since a failure can be there for long.
    const beside = Math.max(MORE, noticeRoom + MORE - this.notice.takes - 2 * APART),
      strap = strapped && this.strap(t, alone, faces.get(selected)?.name, notice ? beside : rest + lent, place > 0);
    const captionIcon = (name, fills = false) => svg(`mods/tc-docs/${name}.svg`).size(windowIcon - (fills ? 4 : 0));
    return (
      h_flex()
        .id("sheet-tab-row")
        .relative()
        .size_full()
        .min_w(0)
        .pl(left)
        .pr(right)
        .child(windowLight(t, { x: from }))
        // The top of the page's own sheet, which the panes hang from.
        .child(div().absolute().top(FRAME).left(sheetAt).right(FRAME).h(TOP_ROW).rounded_t(ROUND).bg(t.background))
        // The margin beside the first pane is plain, so with the sidebar hidden the light goes out on its way down to it.
        .when(lone, (e) =>
          e.child(
            div()
              .absolute()
              .top(FRAME)
              .left(0)
              .w(FRAME)
              .h(TOP_ROW)
              .child(boxes([{ x: 0, y: 0, w: FRAME, h: TOP_ROW }], down(part(t.canvas, 0), t.canvas))),
          ),
        )
        .pb((TOP_ROW - TAB_HEIGHT) / 2)
        .when(drag, (el) => el.child(dragCursor("grabbing")))
        .on_size_change(({ width, height }, cx) => {
          this.rowHeight = height;
          // A resize can reach the previous tree. Read the live edge, but keep the frame inset
          // through a drag: layout() can still be reporting the edge where the drag began.
          const edge = sidebarEdge(findNode(layout(), SIDEBAR.id)),
            scale = settings().zoom;
          if (!edge || !this.rowFrom || scale !== this.rowScale || this.rowInset === undefined) {
            const viewport = globalThis.window?.viewport_size?.().width;
            this.rowInset = viewport === undefined ? undefined : viewport - width - edge * scale;
            this.rowScale = scale;
          }
          if (width === this.rowWidth && this.rowFrom === edge && !this.rowEdgeMoved) return;
          this.rowEdgeMoved = false;
          this.rowFrom = edge;
          this.rowWidth = width;
          cx.notify();
        })
        .on_hover((inside, cx) => this.strip.hover(inside, cx))
        .on_window_mouse_move((e, cx) => this.drag.moved(e, cx))
        .on_mouse_down_out(edgePressed)
        .on_window_mouse_up("left", (e, cx) => {
          this.drag.dropped(cx);
          edgeReleased(e, cx);
        })
        // Let go somewhere else. A tab under the pointer is told after this.
        .on_window_mouse_up("middle", (_e, cx) => {
          cx.timer.after(1, () => {
            this.middle = null;
          });
        })
        .on_scroll_wheel((e, cx) => {
          if (!this.drag.press && !this.strip.wheel(e, cx, zoom)) this.wheel(e);
        })
        .when(Boolean(sidebar?.hidden), (el) =>
          el.child(
            h_flex()
              .h(TAB_HEIGHT)
              .self_end()
              .flex_none()
              .items_center()
              .child(
                Button.new("restore-sidebar")
                  .map(named("restore-sidebar"))
                  .size(ROW)
                  .flex_none()
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(lookOf(t).corner)
                  .cursor_pointer()
                  .text_color(t.muted)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .active((s) => s.bg(t.pressed))
                  .focus((s) => s.bg(t.selected))
                  .accessibility_label("Show sidebar")
                  .on_mouse_down("left", (_e, cx) => this.down(cx))
                  .on_click(toggleSidebar)
                  .child(svg(SIDEBAR_ICON).size(ICON))
                  .map(
                    tipOn(t, "restore-sidebar", { title: "Show sidebar", keys: keysFor("layout.toggle", "sidebar") }),
                  ),
              ),
          ),
        )
        // Before what goes sideways, so they're always there to go back to.
        .when(pins.length > 0, (el) =>
          el.child(
            h_flex()
              .id("pinned-tabs")
              .relative()
              .flex_none()
              .h_full()

              .ml(lead)
              .items_end()
              .children([...pins.map(item), ...pins.filter((tab) => tab.id === up?.id).map(lifted)]),
          ),
        )
        .child(
          div()
            .relative()
            .flex_initial()
            .min_w(0)
            .h_full()
            .px(ends)
            .ml((pins.length ? seam : lead) - ends) // What cuts the tabs begins as far before them as it always did, or a dragged one's shadow is cut there.
            .when(!fits || !this.drag.isMoving, (el) => el.overflow_hidden())
            .when(!fits, (el) => {
              const wide = el.w(this.drag.ends(tabsPx) + 2 * ends).flex_none();
              return this.strip.moving ? this.strip.slides(wide) : this.pins.strips(wide, this.drag.isMoving);
            })

            .child(
              this.strip
                .place(h_flex().id("tab-strip"))
                .h_full()
                .items_end()
                // A second press on a × can land between tabs that are sliding over, which Herdr would take for its title bar's.
                // The band above the tabs is the title bar's still.
                .on_mouse_down("left", (e, cx) => {
                  if (e.local_position.y >= e.bounds.height - TAB_HEIGHT * zoom) cx.stop_propagation();
                })
                .children([
                  ...this.gone.draw(),
                  ...others.map(item),
                  ...others.filter((tab) => tab.id === up?.id).map(lifted),
                ]),
            ),
        )
        // It would be the heaviest line up here, so it's there only while you're on the row.
        .children(
          !this.strip.over && !this.strip.pulling
            ? []
            : this.strip.bar(t, "tabs", tabsPx, left + restore + lead + pinPx),
        )
        .when(!fits && listed, (el) => el.child(list()))
        .child(
          this.drag
            .follows(div().id("after-tabs"))
            .h(TAB_HEIGHT)
            .self_end()

            .flex_none()
            .flex()
            .items_center()
            .child(
              this.button(
                t,
                "tab-new",
                svg("mods/tc-docs/plus.svg").size(ICON),
                "New tab",
                () => this.hang({ width: 250, height: 640 }, { tab: "new" }),
                { keys: keysFor("tab.new") },
              ),
            ),
        )
        .child(
          h_flex()
            .id("grab")
            .flex_1()
            .min_w(Math.min(grab, grabLeast)) // The row has room for all of it. A drag narrows the window's part a draw sooner, and this gives way to that.
            .h(TAB_HEIGHT)
            .self_end()
            // At its end, so its × stays where it is as the notice narrows and as tabs come and go.
            .justify_end()
            .when(Boolean(notice), (el) => el.px(noticeRoom < ROW ? 0 : APART).child(notice)),
        )
        .children([strap].filter(Boolean))
        .child(
          h_flex()
            .h(TAB_HEIGHT)
            .self_end()
            .flex_none()
            .items_center()
            .gap(2)
            .child(
              h_flex()
                .relative()
                .gap(NAV_GAP)
                .children([...sides.map(panelButton), stillButton()]),
            )
            .when(w?.buttons, (el) =>
              el.child(
                h_flex()
                  .ml(compact ? 0 : CLEAR - 2)
                  .gap(compact ? 4 : 8)
                  .flex_none()
                  .child(
                    this.button(t, "minimize", captionIcon("minus"), "Minimize", () => run("window.minimize"), caption),
                  )
                  .child(
                    this.button(
                      t,
                      "maximize",
                      captionIcon(w.maximized ? "window-restore" : "square", true),
                      w.maximized ? "Restore" : "Maximize",
                      () => run("window.maximize"),
                      caption,
                    ),
                  )
                  .child(
                    this.button(
                      t,
                      "close-window",
                      captionIcon("x"),
                      "Close window",
                      () => run("window.close"),
                      caption,
                    ),
                  ),
              ),
            ),
        )
    );
  }
}
