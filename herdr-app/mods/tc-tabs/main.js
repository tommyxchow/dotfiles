// Modified by tc from Herdr's sheet-tabs (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in
// the dotfiles repo). This copy draws the row over the sheet in the `tc` layout. Changes here:
// - Dragging a tab shows where it lands before the drop: it lifts and follows the pointer, and the others step aside
//   (Herdr shows nothing until the drop, which takes the place of the tab under it). Let go well below the row and
//   nothing moves. Tabs slide to a new place, after a drop or when one closes (Herdr's jump).
// - The middle button closes a tab, in the row and in the list of all of them (hidden.js).
// - The × closes a tab with a session in it on a second press, and says what that would lose (shared/close-twice.js).
// - Closing a tab asks first while an agent in it is working or waits on you (shared/close-tab.js). The keys that close a tab or a pane
//   come here too (set-keys.mjs), so they ask as well.
// - A tab's name, picture and mark come from shared/tab.js: an agent is called and marked as its row in the sidebar is, a shell
//   by its folder, and Home and Docs have their icons. Every icon keeps its color (Herdr fades those of closed tabs).
// - A closed tab under the pointer lights up as a row does, and only the open one is joined to the sheet.
// - A tab is as wide closed as it is open, so opening another moves none of them (Herdr's open one is about 38px wider). Every
//   tab ends in one slot: its mark, or else a × (Herdr has a × on the open tab only). The feet of the open one lie over the
//   tabs beside it.
// - Color on a tab says how it's doing and nothing else: a red tint and a dot while it needs you, a check once it
//   finished and until you look, amber while it works (Herdr has a mark on each, and no fill).
// - Resting on an agent's tab opens the card its row in the sidebar has. The Docs tab goes by the doc in it, or by one that
//   began to ask while it was behind another, with the dot and the tint an agent's has, or how many ask (shared/doc-tab.js). Every tooltip is ours (shared/tip.js), and any other tab's says its full name where that's cut
//   (Herdr's is the open tab's name).
// - A tab that takes another name keeps its width while the pointer is on the row, so nothing moves from under a press.
// - With less room every tab gets narrower, and then the row goes sideways and rests on whole tabs (shared/tab-strip.js): a
//   thumb wheel, a swipe or Shift with the wheel moves it, and a plain wheel still goes from tab to tab. Herdr's row fades the
//   tab it cuts at each end, and has a count of the hidden ones there.
// - The new tab menu and the list of tabs hang under their button (Herdr's open over it, at the pointer), and
//   the new tab and right-click menus are ours (tc-menu).
// - The count of all tabs turns red and says how many need you when one of them is out of view, with those first in its list, and
//   has the orange mark when the work of one out of view went wrong.
// - Tabs never take the last stretch before Files and Changes, so there's always somewhere to grab the window (Herdr leaves
//   10px there, and tabs take the rest).
// - It's the only row over a session alone in its tab: where that works is said before Files and Changes, and a button beside it splits it
//   and copies its folder or branch (Herdr has a second row with the same name and icon again). All of it gives way to the tabs.
// - A notice is said in the empty stretch between the tabs and Files and Changes, in place of those (strip-notice.js, Herdr's is a card in
//   the bottom right corner).
// - Colors, corners, text and icons are the look our mods share (shared/look.js), and Changes has a branch for its
//   icon, which is Lucide's (ISC).

import { View, div, svg } from "gpui-kit";
import { Button, h_flex } from "gpui-base";
import {
  spaces,
  panes,
  checking,
  nextCommand,
  run,
  props,
  theme,
  window,
  shared,
  setShared,
  layout,
  settings,
} from "herdr";
import { HIDDEN_WIDTH, HiddenTabs, hiddenHeight } from "./hidden.js";
import { LOOKS_MS, NOTICE_PX, StripNotice } from "./strip-notice.js";
import { aside, landing, reordered, starts, total } from "./strip.js";
import { agentCard, cardFacts } from "./shared/agent-card.js";
import { STOPPED, TAB_AGENTS, TAB_ASKS } from "./shared/home-data.js";
import { HoverCards } from "./shared/hover-card.js";
import { cutName, folderPath, liveTerminals, markPx, picture, tabFace, tabMark, whereIn, worst } from "./shared/tab.js";
import { LOOK, closeHere, closeTab, look } from "./shared/close-tab.js";
import { CloseTwice } from "./shared/close-twice.js";
import { PASTE, pasteHere, rememberChat } from "./shared/paste.js";
import { named } from "./shared/counted.js";
import { COUNT, setCounting, startCounting } from "./shared/use-count.js";
import { count } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { codeBeside, codeWords, codeWordsPx } from "./shared/code-font.js";
import { LISTENS, OWN_KEYS } from "./shared/own-keys.js";
import { menuTall, openMenu } from "./shared/open-menu.js";
import { TEXT, ROW, ICON, dress, lookOf, mix, raised } from "./shared/look.js";
import { Motion, NEXT, NO_FILL, PICK, isStill, lights, lit, slid } from "./shared/motion.js";
import { NOTICES } from "./shared/notices.js";
import { keysFor } from "./shared/shortcut.js";
import { hear } from "./shared/tell.js";
import { tipOn } from "./shared/tip.js";
import { rename, renameHere } from "./shared/rename.js";
import { TabStrip, evenly, widest } from "./shared/tab-strip.js";
import { SIDEBAR, findNode, lightsRoom, rememberWidth, toggleSidebar } from "./shared/sidebar.js";
import { needsTint, rowMark } from "./shared/work-states.js";

const TAB_HEIGHT = 35;
// The open tab's corners, and the two curves at its feet that join it to the sheet.
const FOOT = 9;
const NAME_MOST = 170;
// The measure is an estimate, so a name close to the edge counts as cut.
// Files and Changes at the row's end, and how wide each is, with its name or as an icon alone.
const PANEL_SIDES = [
    ["files", "Files", "mods/files/file.svg"],
    ["changes", "Changes", "mods/tc-tabs/git-branch.svg"],
  ],
  PANEL_GAP = 2;
const sidePx = ([, label], named) => 18 + ICON + (named ? 6 + textPx(label, TEXT) : 0);
const isCut = ({ name }, room) => textPx(name, TEXT) > Math.min(NAME_MOST, room) - 8;
// How far a press moves before it's a drag, so a click with a shaky hand still opens the tab, and how far under the
// row the pointer has to be to call one off.
const DRAG_FROM = 4,
  CALL_OFF = 60;
// How long a pointer that doesn't move on the row still keeps the tabs as wide as they are.
const STILL = 8000;
// How long it's held at an end between one hidden tab and the next, so each can be seen as it comes.
const PULL_MS = 260;
// How long a drop is shown before Herdr has it, and then taken back.
const SENT_MS = 1500;
// The free stretch that moves the window, about as wide as a tab so it's hit without aiming, and what's left of it where
// the row is too narrow for that, after one tab at `NARROW`, the button that lists them all and the panels' icons.
const GRAB = 120,
  GRAB_LEAST = 10;
// How narrow tabs get before the row goes sideways instead. Of 137 names my tasks had, 27 looked like another's in a tab of
// 100, 7 in one of 120 and none in one of 130.
const NARROW = 130;
// What the button that lists every tab has beside its words: its ends, its arrow, and room for the mark it can have.
const LIST = 64;
// Tabs making room and closing a gap, at the pace of everything else of ours. What was just drawn somewhere else is
// put there `AT_ONCE`, since Herdr moves only what had a policy before it changed.
const SLIDE = { duration: 160, easing: "ease-out" },
  AT_ONCE = { duration: 1 };
// What keeps a lit tab off its neighbors, and how far the open one's feet reach over them past that. Every tab has room for
// feet and laps its neighbors by as much, so which one is open changes no width.
const SIDE = 2,
  LAP = FOOT - SIDE;
// What a tab has before its picture and after its slot, and the gap on either side of its name. After the slot it's less, so
// the ×'s box is as far from the tab's end as from its top.
const START = 11,
  END = 8,
  GAP = 7;
const around = (face) => START + ICON + GAP + GAP + markPx(face) + END;
// The most of where a session works that's said, what's kept clear of it, and the button after it.
const WHERE_MOST = 340,
  DOT = " · ",
  APART = 10,
  MORE = ROW + APART;
const openTabs = (n) => count(n, "open tab");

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
    this.press = null; // The tab held down: { id, x, scroll }, and once it's dragged { by, left, place, off, pull } too.
    this.rest = null; // One just let go, on its way into its slot: { id, left }, and `home` once it's told to go there.
    this.last = null; // The tab the last press was on.
    this.twice = false; // Whether the last press on a × is the second of two on its tab.
    this.middle = null; // The tab the middle button went down on.
    this.closer = new CloseTwice();
    this.cards = new HoverCards();
    this.strip = new TabStrip();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.shown = [];
    this.lap = 0;
    this.widths = new Map();
    this.wants = new Map(); // How wide a tab of each name is with room to spare.
    // The tabs' ids as last drawn, where each one was, and how far each still has to come to its new place.
    this.order = "";
    this.drawnAt = new Map();
    this.slides = null;
    this.turn = 0;
    this.sent = null; // The order a drop asked for, until Herdr has it.
    this.squeezed = false; // Whether tabs are too narrow for their usual insides.
    // Whether the pointer is on the row and about to press, and how wide each tab was as it got there. `inside` is only whether
    // it's there, which it stays for Herdr once it leaves the window over the row.
    this.over = false;
    this.held = null;
    this.inside = false;
    this.movedAt = 0;
    this.still = null;
    startCounting(cx);
    // The keys that close or rename something, which ask as the × and a second press do, a paste a page passes on, and the
    // switch for counting what you use.
    if (!checking())
      cx.spawn(async (cx) => {
        for (;;) {
          const said = String(await nextCommand()).replace(`${LISTENS}.`, ""),
            command = OWN_KEYS[said];
          // Not waited for, so a key pressed meanwhile is heard.
          if (said.startsWith(LOOK)) {
            look(said.slice(LOOK.length), cx.timer).catch((e) =>
              console.log(`tc-tabs: ${said} failed: ${e?.message ?? e}`),
            );
            continue;
          }
          // One Herdr refuses, as with no pane in front, mustn't end the loop that listens for the rest.
          try {
            if (command) (command.endsWith(".rename") ? renameHere : closeHere)(command);
            else if (`${LISTENS}.${said}` === PASTE) pasteHere();
            else if (said.startsWith(COUNT)) setCounting(said.slice(COUNT.length));
          } catch (e) {
            console.log(`tc-tabs: ${command ?? said} failed: ${e?.message ?? e}`);
          }
        }
      });
    if (checking()) return;
    hear(this, cx, [NOTICES], (cx) => cx.notify());
    cx.timer.every(LOOKS_MS, (cx) => this.notice.look(cx));
  }

  // ---- Dragging a tab

  dragging() {
    return this.press?.place !== undefined;
  }
  pressed(e, id) {
    this.press = { id, x: e.position.x / settings().zoom, scroll: this.strip.px };
  }

  // Every move in the window, since a drag goes on past the row's edge.
  moved(e, cx) {
    this.movedAt = Date.now();
    if (this.inside && !this.over) this.hovered(true, cx);
    const press = this.press;
    if (!press) return;
    if (e.pressed_button !== "left") {
      this.press = null;
      cx.notify();
      return;
    } // Let go where nothing said so.
    const zoom = settings().zoom,
      by = e.position.x / zoom - press.x;
    if (this.shown.length < 2 || (!this.dragging() && Math.abs(by) < DRAG_FROM)) return;
    this.follow(by, e.local_position.y / zoom > TAB_HEIGHT + CALL_OFF, cx);
  }

  // The stretch of the tabs that shows, of `all` px.
  view(all) {
    const start = this.strip.px,
      { pitch, whole } = this.strip;
    return { start, end: pitch ? start + whole * pitch + this.lap : all };
  }

  // Puts the dragged tab `by` from where it was pressed, inside what shows of the strip, and works out where it lands.
  follow(by, off, cx) {
    const press = this.press,
      ids = this.shown.map((tab) => tab.id),
      wide = (this.widths.get(press.id) ?? 0) + this.lap;
    if (!ids.includes(press.id)) return;
    const from = starts(ids, this.widths).get(press.id),
      all = total(ids, this.widths) + this.lap,
      { start, end } = this.view(all);
    const more = { left: start > 1, right: end < all - 1 },
      want = from + by + start - press.scroll;
    // Never moved off where it was picked up.
    let least = start,
      most = Math.max(least, end - wide);
    if (start === press.scroll) {
      least = Math.min(least, from);
      most = Math.max(most, from);
    }
    // Called off, it goes back to its slot at once, which says that letting go there moves nothing.
    const left = off ? from : Math.max(least, Math.min(most, want)),
      place = off ? ids.indexOf(press.id) : landing(ids, this.widths, press.id, left);
    const pull = off ? 0 : want < least && more.left ? -1 : want > most && more.right ? 1 : 0,
      same = left === press.left && place === press.place && off === press.off;
    Object.assign(press, { by, left, place, off, pull });
    if (pull) this.pull(cx);
    if (!same) cx.notify();
  }

  // Held against an end of a strip that goes on there, it brings the next tab into view, and the one after, until it's
  // let go or drawn back.
  pull(cx) {
    if (this.pulling) return;
    this.pulling = cx.timer.after(PULL_MS, (cx) => {
      const pull = this.press?.pull,
        was = this.strip.at;
      if (pull) this.strip.go(was + pull, cx);
      if (this.strip.at === was) {
        this.pulling = null;
        return;
      }
      cx.notify();
      // The strip has moved under it by then.
      cx.timer.after(NEXT, (cx) => {
        this.pulling = null;
        if (this.dragging()) this.follow(this.press.by, this.press.off, cx);
      });
    });
  }

  // Let go, wherever that is. It comes to rest from there, still lifted over the tabs it passes, which are already
  // where they'll be.
  dropped(cx) {
    if (this.dragging()) this.follow(this.press.by, this.press.off, cx); // A tab can have opened or closed since it last moved.
    const press = this.press;
    // A click is the tab's to answer, and Herdr tells the row first.
    if (press && press.place === undefined) {
      cx.timer.after(1, () => {
        if (this.press === press) this.press = null;
      });
      return;
    }
    this.press = null;
    if (!press) return;
    const still = isStill(),
      rest = (this.rest = { id: press.id, left: press.left, home: still });
    if (!still)
      cx.timer.after(NEXT, (cx) => {
        rest.home = true;
        cx.notify();
      });
    cx.timer.after(2 * NEXT + SLIDE.duration, (cx) => {
      if (this.rest !== rest) return;
      this.rest = null;
      // The one that moved stays in view, rather than the open one.
      this.strip.kept = false;
      if (!this.dragging())
        this.strip.show(
          this.shown.findIndex((tab) => tab.id === rest.id),
          cx,
        );
      cx.notify();
    });
    const ids = this.shown.map((tab) => tab.id);
    if (ids.indexOf(press.id) !== press.place) {
      run("tab.move", { id: press.id, index: press.place + 1 });
      // Drawn moved at once, since a space on another machine takes a moment to say so.
      const sent = (this.sent = reordered(ids, press.id, press.place));
      cx.timer.after(SENT_MS, (cx) => {
        if (this.sent === sent) {
          this.sent = null;
          cx.notify();
        }
      });
    }
    cx.notify();
  }

  // The tabs as a drop just left them, until Herdr has them so too, or has others.
  inOrder(tabs) {
    const { sent } = this;
    if (!sent) return tabs;
    if (
      tabs.length !== sent.length ||
      !tabs.every((tab) => sent.includes(tab.id)) ||
      tabs.every((tab, i) => tab.id === sent[i])
    ) {
      this.sent = null;
      return tabs;
    }
    return sent.map((id) => tabs.find((tab) => tab.id === id));
  }

  // Finds the tabs that were drawn somewhere else a moment ago, which start from there and slide to their place. None
  // does on a first draw, in another space, or where the computer asks for less motion.
  settle(ids, cx) {
    const order = ids.join("|");
    if (order === this.order) return;
    this.order = order;
    // Each is named anew, or Herdr would take the step from the old place to the new one for a move of its own.
    this.turn++;
    // Nor would it say that the pointer left one. It says so again for the one it's on now.
    for (const id of ids) for (const part of ["tab", "close"]) this.motion.over.delete(`${part}-${id}`);
    this.cards.reset();
    for (const part of ["tab-", "close-"]) this.motion.tips?.forget(part);
    const at = starts(ids, this.widths),
      by = new Map(
        ids.map((id) => [id, (this.drawnAt.get(id) ?? at.get(id)) - at.get(id)]).filter(([, px]) => Math.abs(px) > 1),
      );
    const slides = (this.slides = by.size && !isStill() ? { by, home: false } : null);
    if (slides)
      cx.timer.after(NEXT, (cx) => {
        slides.home = true;
        cx.notify();
      });
  }

  // A tab's name changes by itself, like the Docs tab's when a doc begins to ask. With the pointer on the row every tab keeps the
  // width it had, so none moves from under a press, and they take their new ones once it's gone. A tab that comes or goes moves
  // them anyway, and so does a row they'd run past the end of. In one that goes sideways they're one width, whatever they say.
  keptWidths(tabs, rowWidth, most, fits) {
    const of = `${tabs
      .map((tab) => tab.id)
      .sort()
      .join("|")}|${rowWidth}`;
    if (!this.over || this.held?.of !== of) {
      const widths = new Map(tabs.map((tab) => [tab.id, this.widths.get(tab.id)])),
        measured = tabs.every((tab) => this.widths.has(tab.id));
      this.held =
        this.over && fits && measured && [...widths.values()].reduce((sum, wide) => sum + wide, 0) <= most + 1
          ? { of, widths }
          : null;
    }
    return this.held?.widths ?? null;
  }

  hovered(inside, cx) {
    this.inside = inside;
    this.movedAt = Date.now();
    if (inside !== this.over) {
      this.over = inside;
      cx.notify();
    }
    if (inside) this.waitStill(cx, STILL);
  }
  waitStill(cx, ms) {
    this.still?.cancel();
    this.still = cx.timer.after(ms, (cx) => {
      const left = this.movedAt + STILL - Date.now();
      this.still = null;
      if (!this.over) return;
      if (left > 0) this.waitStill(cx, left);
      else {
        this.over = false;
        cx.notify();
      }
    });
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
  // got, so it's asked as the first card is about to open. One that's up before it answers keeps to what the tab knows.
  cardFor(t, id, { state, about: { agent }, others }) {
    if (this.cards.live(id) && this.cards.openingOf(id) !== null) this.wantCards(true);
    const found = [...(shared(TAB_AGENTS) ?? []), ...(shared(STOPPED) ?? [])].find(
        (one) => one.address === agent.address,
      ),
      known = this.cards.asOpened(id, "known", Boolean(found)) ? found : null;
    return agentCard(t, {
      ...cardFacts(t, known ?? { ...agent, state: state ?? "idle" }),
      note: others.length ? `Also here: ${others.join(", ")}` : null,
    });
  }
  wantCards(on) {
    if ((shared(TAB_ASKS) ?? null) !== on) setShared(TAB_ASKS, on);
  }

  // Where the one session in the tab works, and the button for what else the strip over it has in a split. The words can be dragged as the
  // bare row can. `room` is what's left beside the tabs: first the folder goes, then the branch, then the button.
  strap(t, pane, name, room) {
    const words = whereIn(pane, name),
      wide = (some) => codeWordsPx(some.join(DOT)),
      most = Math.min(WHERE_MOST, room - MORE - APART),
      says = [words, words.slice(-1)].find((some) => some.length && wide(some) <= most) ?? [],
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
            .map(codeBeside())
            // The branch is what tells two sessions on one project apart, so it's as bright as the buttons beside it.
            .children(
              says.map((one, i) =>
                div()
                  .when(one === pane.branch, (el) => el.text_color(t.muted))
                  .child(i < says.length - 1 ? `${one}${DOT}` : one),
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

  // The end of a tab, one size whatever is in it but a dot with a count: its mark, or a × where it has none. The open one's mark gives way to the ×
  // under the pointer. A closed one's doesn't, so a press meant to open what needs you never closes it.
  ending(t, tab, face, { open, sheet, squeeze }, ink, lifted) {
    const { corner, faint } = lookOf(t),
      mark = tabMark(t, face, !lifted && Boolean(this.dragging() || this.rest)),
      close = !squeeze && (!mark || open),
      armed = this.closer.words("tab", tab.id),
      shown = !mark || Boolean(armed) || this.motion.has(`tab-${tab.id}`);
    const layer = (id, on, el) =>
      div()
        .id(`${id}-${tab.id}`)
        .absolute()
        .top(0)
        .bottom(0)
        .right(0)
        .w(id === "mark" ? markPx(face) : ICON)
        .flex()
        .items_center()
        .justify_center()
        .opacity(on ? 1 : 0)
        .transition("opacity", PICK)
        .child(el);
    return (
      div()
        .relative()
        .h(ICON)
        .w(markPx(face))
        .ml(squeeze ? 4 : GAP)
        .flex_none()
        .when(Boolean(mark), (el) => el.child(layer("mark", !close || !shown, mark)))
        // Its box reaches past the slot on every side.
        .when(close, (el) =>
          el.child(
            layer(
              "ending",
              shown,
              lit(t, `close-${tab.id}`, div(), { radius: corner - 3 })
                .size(22)
                .flex_none()
                .flex()
                .items_center()
                .justify_center()
                .cursor_pointer()
                .accessibility_label(armed ?? "Close tab")
                .map(
                  tipOn(
                    t,
                    `close-${tab.id}`,
                    this.dragging() ? null : (armed ?? { title: "Close tab", keys: keysFor("tab.close") }),
                  ),
                )
                .when(Boolean(armed), (el) => el.bg(open && sheet ? mix(sheet.color, sheet.ink, 0.12) : t.selected))
                // The second press of two on a mark, which opened the tab and brought the × up under the pointer, closes nothing. The
                // first can have taken the mark away, so it goes by what that one was on.
                .on_mouse_down("left", (e, cx) => {
                  const twice = (this.twice = e.click_count > 1 && this.last === tab.id);
                  this.under = e.bounds;
                  this.down(cx);
                  if (twice) this.last = tab.id;
                })
                .on_click((_e, cx) => {
                  cx.stop_propagation();
                  if (!this.twice && this.closer.close("tab", tab.id, cx))
                    this.motion.tips?.now(`close-${tab.id}`, this.under, cx);
                  cx.notify();
                })
                .child(
                  svg("mods/pane/close.svg")
                    .size(12)
                    .text_color(
                      // Red can be lost on a program's own background, so there it's that program's ink.
                      armed && !(open && sheet)
                        ? t.error_words
                        : armed || this.motion.has(`close-${tab.id}`)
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
            ),
          ),
        )
    );
  }

  // A tab as the row has it and, `lifted`, as it is under the pointer.
  tab(t, tab, face, { open, sheet, squeeze, most, wide }, lifted = false) {
    const {
        corner,
        line,
        tab: { tall, icon },
      } = lookOf(t),
      needs = !open && !lifted && face.state === "blocked",
      ink = open ? (sheet?.ink ?? t.foreground) : lifted || needs ? t.foreground : t.muted;
    const pic = picture(face, ink),
      full = open || tall === TAB_HEIGHT;
    return (
      h_flex()
        .id(`tab-${tab.id}`)
        .relative()
        .items_center()
        .flex_none()
        .text_size(TEXT)
        .text_color(ink)
        .font_medium()
        .h(open ? TAB_HEIGHT : tall)
        .pl(squeeze ? 4 : START)
        .pr(squeeze ? 4 : END)
        .when(Number.isFinite(most), (el) => el.max_w(most))
        .when(wide !== null, (el) => el.w(wide))
        .when(full, (el) => el.rounded_t(FOOT))
        .when(!full, (el) => el.rounded(corner))
        .when(open, (el) => el.bg(sheet?.color ?? t.background))
        .when(needs, (el) => el.bg(needsTint(t)))
        // The open one stays as it is under the pointer, which only brings its × up.
        .when(!lifted && !this.dragging(), (el) =>
          el
            .map(lights(t, `tab-${tab.id}`, { radius: corner, color: open ? NO_FILL : t.hover }))
            .when(!open, (el) => el.hover((s) => s.text_color(t.foreground))),
        )
        // Off the row, it has the surface and the edge of everything that floats.
        .when(!open && lifted, (el) =>
          el
            .bg(t.popover)
            .map(raised.tip)
            .child(div().absolute().inset_0().rounded(corner).border_1().border_color(line)),
        )
        .when(Boolean(pic), (el) =>
          el.child(
            div()
              .flex_none()
              .mr(squeeze ? 4 : GAP)
              .opacity(open || lifted || needs ? 1 : icon)
              .child(pic),
          ),
        )
        .child(
          cutName(
            div()
              .min_w(0)
              .when(wide !== null, (el) => el.flex_1())
              .when(wide === null, (el) => el.max_w(NAME_MOST)),
            face.name,
          ).child(face.name),
        )
        .when(!squeeze && Boolean(tab.zoomed), (el) =>
          el.child(svg("mods/pane/unzoom.svg").size(12).ml(GAP).flex_none().text_color(t.picked)),
        )
        // With no room to spare only a mark stays.
        .when(!squeeze || Boolean(tabMark(t, face)), (el) =>
          el.child(this.ending(t, tab, face, { open, sheet, squeeze }, ink, lifted)),
        )
    );
  }

  // A tab in its room, the open one with its feet.
  slot(t, el, { open, sheet, compact }) {
    const foot = (side) =>
      svg(`mods/tc-tabs/foot-${side}.svg`)
        .size(FOOT)
        .absolute()
        .bottom(0)
        .text_color(sheet?.color ?? t.background);
    return h_flex()
      .relative()
      .h(TAB_HEIGHT)
      .items_center()
      .flex_none()
      .px(compact ? SIDE : FOOT)
      .child(el)
      .when(open && !compact, (el) => el.child(foot("left").left(0)).child(foot("right").right(0)));
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx));
    if (this.menu) return this.menu.render(t);
    const space = spaces().find((p) => p.active);
    const shown = this.inOrder(space?.tabs ?? []);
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
    // With the sidebar gone the sheet would touch the window's edge: give it the same margin as on the right.
    const leftMargin = findNode(root, "sheet-left-margin");
    if (leftMargin && Boolean(leftMargin.hidden) === Boolean(sidebar?.hidden))
      run(sidebar?.hidden ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = Math.max(0, lightsRoom(root) - (sidebar?.hidden ? 0 : (sidebar?.size?.px ?? 0)));
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    const windows = w?.platform === "windows";
    const rowWidth = (this.rowWidth ?? Infinity) / zoom;
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + 16 : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const compact = rowWidth - Math.max(11, lightsPadding) - 12 - captions - restore - 28 < 90;
    const left = Math.max(compact ? 4 : 11, lightsPadding);
    const right = compact ? 4 : 12;
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    const allRoom = rowWidth - left - right - restore - captionWidth - 28;
    // Keep room for the active tab before giving any of it to the panels.
    const mySides = PANEL_SIDES.filter(([id]) => enabled.includes(id)),
      sidesPx = (named) => mySides.reduce((sum, side) => sum + sidePx(side, named) + PANEL_GAP, 0);
    const panelWidths = sidesPx(true),
      iconWidths = sidesPx(false);
    this.lap = compact ? 0 : 2 * LAP; // How much of a tab's box lies over its neighbors.
    // The button that lists every tab, which goes only once the open one would have less than its least.
    const button = LIST + textPx(`${shown.length} of ${shown.length}`, TEXT),
      listRoom = shown.length > 1 ? button : 0;
    // What the tabs need before anything else takes room: the open one at its narrowest, and with it the button or a second tab.
    const least = NARROW + this.lap,
      both = least + (listRoom && Math.max(listRoom, NARROW));
    // Between + and the panels, which lose their words before it gets any narrower.
    // A notice's mark fits in it, however narrow the row is.
    const grabLeast = this.notice.one ? ROW : GRAB_LEAST,
      grab = compact && !this.notice.one ? 0 : Math.max(grabLeast, Math.min(GRAB, allRoom - both - iconWidths)),
      tabRoom = allRoom - grab;
    const panelLabels = tabRoom >= both + panelWidths;
    const panelIcons = panelLabels || tabRoom >= least + iconWidths;
    const tabWidth = tabRoom - (panelLabels ? panelWidths : panelIcons ? iconWidths : 0);

    // A full-screen program that paints its own background (black, say) fills the sheet under the
    // active tab: the tab takes that color too, so it still reads as part of the sheet.
    const onSheet = allPanes.filter((p) => p.tab === selected);
    const sheetColor =
      (onSheet.find((p) => p.zoomed) ?? (onSheet.length === 1 ? onSheet[0] : null))?.program_background ?? null;
    const sheet = sheetColor && { color: sheetColor, ink: inkOn(sheetColor) };
    const alone = onSheet.length === 1 ? onSheet[0] : null;
    const faces = new Map(shown.map((tab) => [tab.id, tabFace(tab, allPanes, live)]));
    this.shown = shown;
    // Every tab as wide as it wants while they fit, then the widest ones less, and then all of them one width, going sideways.
    const wantOf = (tab) => `${faces.get(tab.id).name}|${Boolean(tab.zoomed)}|${markPx(faces.get(tab.id))}`,
      guess = (tab) => Math.min(NAME_MOST, textPx(faces.get(tab.id).name, TEXT)) + around(faces.get(tab.id)) + 2 * SIDE;
    const cap = shown.length
      ? widest(
          shown.map((tab) => this.wants.get(wantOf(tab)) ?? guess(tab)),
          tabWidth - this.lap,
          { least: NARROW },
        )
      : Infinity;
    const held = this.keptWidths(shown, rowWidth, tabWidth - this.lap, cap !== null),
      fits = held !== null || cap !== null,
      listed = !fits && tabWidth - button >= least;
    const { whole, each } = fits
      ? { whole: shown.length, each: 0 }
      : evenly(tabWidth - this.lap - (listed ? button : 0), { least: NARROW });
    const room = fits ? (cap ?? Infinity) : each,
      most = Math.max(0, room - 2 * SIDE);
    if (!held) this.squeezed = room < NARROW - 10;
    const lookFor = ({ id, active: open }) => {
      const kept = held && held.get(id) - 2 * SIDE;
      return {
        open,
        sheet: open && sheet,
        squeeze: this.squeezed,
        compact,
        most: kept ?? most,
        wide: kept ?? (fits ? null : most),
      };
    };
    // A kept width is a whole name's or a cut one's, so it's by what the tab wants.
    const cut = (tab, face, look) =>
      (held && (this.wants.get(wantOf(tab)) ?? guess(tab) + 8) > held.get(tab.id) + 1) ||
      isCut(face, held ? Infinity : look.most - around(face));
    this.strip.lay(fits ? { all: shown.length } : { all: shown.length, whole, pitch: each });
    if (!this.dragging() && !this.rest) this.strip.keep(selected, active, cx);
    // A card goes when the row starts to move, and when its tab goes or has no more to say, like an agent's that ended.
    // Herdr says of neither that the pointer left.
    const off = Boolean(this.strip.moving) && !this.wasMoving;
    this.wasMoving = Boolean(this.strip.moving);
    if (this.cards.on && (off || !faces.get(this.cards.on.slice("card-".length))?.about)) this.cards.reset();
    const ids = shown.map((tab) => tab.id),
      here = new Set(ids);
    // It closed, or another space came up, mid-drag.
    if (this.press && !here.has(this.press.id)) this.press = null;
    if (this.rest && !here.has(this.rest.id)) this.rest = null;
    for (const id of this.widths.keys()) if (!here.has(id)) this.widths.delete(id);
    this.settle(ids, cx);
    const drag = this.dragging() ? this.press : null,
      at = starts(ids, this.widths),
      step = drag && aside(ids, this.widths, drag.id, drag.place);
    this.drawnAt = new Map(ids.map((id) => [id, at.get(id) + (step?.get(id) ?? 0)]));
    const up = drag
      ? { id: drag.id, left: drag.left, policy: drag.off ? SLIDE : AT_ONCE }
      : this.rest
        ? { id: this.rest.id, left: this.rest.home ? at.get(this.rest.id) : this.rest.left, policy: SLIDE }
        : null;

    const item = (tab, i) => {
      const look = lookFor(tab),
        face = faces.get(tab.id),
        id = tab.id,
        coming = this.slides && !this.slides.home;
      // A name that fits and has nothing to add needs no tooltip, and one with a card has that.
      const onClose = this.closer.on(id) || this.motion.has(`close-${id}`), // Its × says what it does.
        says =
          drag || onClose || face.about || this.noticeOver
            ? null
            : look.squeeze || cut(tab, face, look) || face.state || face.asks || face.others.length
              ? face.says
              : null;
      const el = this.tab(t, tab, face, look)
        .on_mouse_down("left", (e, cx) => {
          // Both on this one, not the first on the × of one that has closed.
          const twice = e.click_count === 2 && this.last === id;
          this.cards.hide(cx);
          this.down(cx);
          this.last = id;
          this.pressed(e, id);
          if (twice) rename("tab", id);
        })
        .on_mouse_up("left", () => {
          if (this.press?.id === id && !this.dragging()) run("tab.select", { id });
        })
        // Pressed and let go on the same tab, as a browser has it, so a slip off it closes nothing.
        .on_mouse_down("middle", (_e, cx) => {
          this.cards.hide(cx);
          this.down(cx);
          this.middle = id;
        })
        .on_mouse_up("middle", (_e, cx) => {
          cx.stop_propagation();
          if (this.middle === id) closeTab(id);
          this.middle = null;
        })
        .on_mouse_down("right", (e, cx) => {
          this.cards.hide(cx);
          this.down(cx);
          openMenu(e?.position, { width: 200, height: menuTall(2) }, { tab: "tab", target: { id } });
        });
      const card = `card-${id}`,
        tipped = el.map(tipOn(t, `tab-${id}`, says));
      const inside = this.slot(
        t,
        face.about
          ? this.cards.card(
              card,
              t,
              tipped,
              drag || onClose || this.noticeOver || this.strip.moving ? null : () => this.cardFor(t, card, face),
              { below: true, lights: `tab-${id}` },
            )
          : tipped,
        look,
      );
      return (
        div()
          .id(`tab-slot-${this.turn}-${id}`)
          .relative()
          .flex_none()
          .when(i > 0, (el) => el.ml(-this.lap / 2))
          .when(i < shown.length - 1, (el) => el.mr(-this.lap / 2))
          .when(!this.strip.moving && !this.strip.shows(i) && up?.id !== id, (el) => el.invisible())
          .left(step?.get(id) ?? (coming ? this.slides.by.get(id) : null) ?? 0)
          .when(!isStill(), (el) => el.transition("left", coming ? AT_ONCE : SLIDE))
          .on_size_change((size, cx) => {
            const wide = size.width / zoom - this.lap,
              want = wantOf(tab);
            if (this.widths.get(id) !== wide) this.widths.set(id, wide); // The same one is only drawn under a new name (settle).
            // Under what it could have been, it's as wide as it wants.
            if (fits && !held && wide < room - 1 && this.wants.get(want) !== wide) {
              this.wants.set(want, wide);
              cx.notify();
            }
          })
          // The dragged one leaves its room behind, which is the gap it would fill, with a soft slot to say so.
          .child(
            up?.id === id
              ? div()
                  .relative()
                  .child(inside.opacity(0))
                  .child(
                    div()
                      .absolute()
                      .top((TAB_HEIGHT - ROW) / 2)
                      .left(compact ? SIDE : FOOT)
                      .right(compact ? SIDE : FOOT)
                      .h(ROW)
                      .rounded(lookOf(t).corner)
                      .bg(t.selected),
                  )
              : inside,
          )
      );
    };
    // Last in the strip, so it's over the ones it passes.
    const lifted = (tab) =>
      div()
        .id("tab-lifted")
        .absolute()
        .bottom(0)
        .left(up.left)
        .when(!isStill(), (el) => el.transition("left", up.policy))
        .child(this.slot(t, this.tab(t, tab, faces.get(tab.id), lookFor(tab), true), lookFor(tab)));

    if (!this.cards.live(this.cards.on)) this.wantCards(null);
    // Lists every tab, and has the mark of the worst one out of view. While that one needs you it says how many do.
    const list = () => {
      const away = shown.filter((tab, i) => !tab.active && !this.strip.shows(i)),
        state = worst(away.map((tab) => faces.get(tab.id).state)),
        red = state === "blocked";
      const needs = red ? shown.filter((tab) => !tab.active && faces.get(tab.id).state === "blocked").length : 0,
        label = [openTabs(shown.length), needs && count(needs, "needs you", "need you")].filter(Boolean).join(", ");
      const el = lit(t, "tab-list", h_flex())
        .h(ROW)
        .min_w(button - 4)
        .px(8)
        .gap(6)
        .items_center()
        .justify_center()
        .text_size(TEXT)
        .font_medium()
        .text_color(red ? t.foreground : t.muted)
        .when(red, (el) => el.bg(needsTint(t)))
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
      return div()
        .h(TAB_HEIGHT)
        .self_end()
        .flex_none()
        .flex()
        .items_center()
        .mr(4)
        .child(el.map(tipOn(t, "tab-list", label)));
    };
    const panel = findNode(root, "panel"),
      body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    // What's left between + and the panels, past the stretch that moves the window.
    const tabsWide = (fits ? total(ids, this.widths) : whole * each) + this.lap + (listed ? button : 0),
      rest = tabWidth - tabsWide,
      labelled = panelLabels && !(this.notice.one && rest + grab < NOTICE_PX),
      strapped = Boolean(alone?.terminal) && panelLabels && this.widths.size === ids.length,
      noticeRoom =
        rest + grab + (panelLabels && !labelled ? panelWidths - iconWidths : 0) - (strapped ? MORE : 0) - 2 * APART,
      noticeOver = (this.noticeOver = this.notice.isOver(noticeRoom)),
      notice = this.notice.draw(t, noticeOver ? tabsWide + ROW + Math.max(0, noticeRoom) : noticeRoom);
    // Files and Changes, over the one fill of whichever is open. It slides from one to the other when you press, and only fades as
    // the panel opens and closes.
    const sides = panelIcons ? mySides : [],
      openSide = sides.findIndex(([id]) => panel && !panel.hidden && body?.active === id);
    if (openSide >= 0) this.sideFill = openSide;
    const panelFill = () => {
      const shows = sides.length ? this.motion.aside("panel-fill", openSide >= 0, sides.length) : null,
        at = Math.min(this.sideFill ?? 0, sides.length - 1);
      return (
        shows &&
        slid(
          shows(div().id("panel-fill"))
            .absolute()
            .top(0)
            .left(sides.slice(0, at).reduce((sum, side) => sum + sidePx(side, labelled) + PANEL_GAP, 0))
            .w(sidePx(sides[at], labelled))
            .h(ROW)
            .rounded(lookOf(t).corner)
            .bg(t.selected),
          this.motion.isPressed("panel-fill"),
          "left",
          "width",
        )
      );
    };
    const panelButton = (side) => {
      const [id, label, icon] = side,
        on = sides[openSide]?.[0] === id;
      const el = lit(t, `panel-${id}`, h_flex(), { color: on ? NO_FILL : t.hover })
        .h(ROW)
        .w(sidePx(side, labelled))
        .gap(6)
        .flex_none()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .accessibility_label(label)
        .text_size(TEXT)
        .text_color(on ? t.foreground : t.muted)
        .hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => this.down(cx))
        .on_click((_e, cx) => {
          if (openSide >= 0 && !on) this.motion.presses("panel-fill");
          this.choosePanel(space, on ? null : id, cx);
        })
        .child(svg(icon).size(ICON))
        .when(labelled, (el) => el.child(label));
      return el.map(tipOn(t, `panel-${id}`, labelled ? null : label));
    };
    // Its button stays however many tabs there are, on room lent by the stretch beside it, and only its words give way to a notice.
    const lent = Math.max(0, Math.min(MORE - rest, grab - grabLeast));
    const strap = strapped && this.strap(t, alone, faces.get(selected)?.name, notice ? MORE : rest + lent);
    const windowIcon = (name) => svg(`mods/tabs/win-${name}.svg`).size(windows && !compact ? 16 : 14);
    const caption = { size: compact ? 20 : windows ? 28 : 22, round: !windows };
    return (
      h_flex()
        .id("sheet-tab-row")
        .relative()
        .size_full()
        .min_w(0)
        .pl(left)
        .pr(right)
        .when(Boolean(drag), (el) => el.cursor_grabbing())
        .on_size_change(({ width }, cx) => {
          if (width === this.rowWidth) return;
          this.rowWidth = width;
          cx.notify();
        })
        .on_hover((inside, cx) => this.hovered(inside, cx))
        .on_window_mouse_move((e, cx) => this.moved(e, cx))
        .on_window_mouse_up("left", (_e, cx) => this.dropped(cx))
        // Let go somewhere else. A tab under the pointer is told after this.
        .on_window_mouse_up("middle", (_e, cx) => {
          cx.timer.after(1, () => {
            this.middle = null;
          });
        })
        .on_scroll_wheel((e, cx) => {
          if (!this.press && !this.strip.wheel(e, cx, zoom)) this.wheel(e);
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
                  .text_color(t.muted)
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .focus((s) => s.bg(t.selected))
                  .accessibility_label("Show sidebar")
                  .on_mouse_down("left", (_e, cx) => this.down(cx))
                  .on_click(toggleSidebar)
                  .child(svg("mods/workspace-chrome/sidebar.svg").size(ICON))
                  .map(
                    tipOn(t, "restore-sidebar", { title: "Show sidebar", keys: keysFor("layout.toggle", "sidebar") }),
                  ),
              ),
          ),
        )
        .child(
          div()
            .relative()
            .flex_initial()
            .min_w(0)
            .h_full()
            .overflow_hidden()
            .when(!fits, (el) => el.w(whole * each + this.lap).flex_none())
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
                .children([...shown.map(item), ...shown.filter((tab) => tab.id === up?.id).map(lifted)]),
            ),
        )
        .when(listed, (el) => el.child(list()))
        .child(
          div()
            .h(TAB_HEIGHT)
            .self_end()
            .flex_none()
            .flex()
            .items_center()
            .child(
              this.button(
                t,
                "tab-new",
                svg("mods/workspace-chrome/plus.svg").size(ICON),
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
            .min_w(strap ? grab - lent : grab)
            .h(TAB_HEIGHT)
            .self_end()
            .justify_center()
            .when(Boolean(notice), (el) =>
              noticeOver
                ? el.relative().child(
                    h_flex()
                      .absolute()
                      .top(0)
                      .right(0)
                      .h(TAB_HEIGHT)
                      .items_center()
                      .child(div().rounded(lookOf(t).corner).bg(t.popover).child(notice)),
                  )
                : el.px(noticeRoom < ROW ? 0 : APART).child(notice),
            ),
        )
        .children([strap].filter(Boolean))
        .child(
          h_flex()
            .h(TAB_HEIGHT)
            .self_end()
            .flex_none()
            .items_center()
            .gap(2)
            .when(sides.length > 0, (el) =>
              el.child(
                h_flex()
                  .relative()
                  .gap(PANEL_GAP)
                  .children([panelFill(), ...sides.map(panelButton)].filter(Boolean)),
              ),
            )
            .when(w?.buttons, (el) =>
              el.child(
                h_flex()
                  .ml(compact ? 0 : 14)
                  .gap(compact ? 4 : 8)
                  .flex_none()
                  .child(
                    this.button(t, "minimize", windowIcon("min"), "Minimize", () => run("window.minimize"), caption),
                  )
                  .child(
                    this.button(
                      t,
                      "maximize",
                      windowIcon(w.maximized ? "restore" : "max"),
                      w.maximized ? "Restore" : "Maximize",
                      () => run("window.maximize"),
                      caption,
                    ),
                  )
                  .child(
                    this.button(
                      t,
                      "close-window",
                      windowIcon("close"),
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
