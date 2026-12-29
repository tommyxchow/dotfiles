// The popup that lists every tab, opened by the count at the end of a row that has some out of view. What needs you comes first
// and then the rest as they stand in the row, and it opens on the first that needs you, or else on the open one.

import { div } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { closeOverlay, panes, props, run, spaces } from "herdr";
import { TEXT, ROW, ICON, FLOAT_CLEAR, FLOAT_ENDS, FLOAT_PAD, lookOf, nested } from "./shared/look.js";
import { menuKeys } from "./shared/menu.js";
import { shaded } from "./shared/open-menu.js";
import { panelKeys, lights, picked } from "./shared/motion.js";
import { closeTab } from "./shared/close-tab.js";
import { cutName, liveTerminals, picture, tabFace, tabMark } from "./shared/tab.js";
import { pastes } from "./shared/paste.js";
import { barRoom, scrollBar } from "./shared/scroll-bar.js";
import { tipOn, tipRoom } from "./shared/tip.js";

// The current tab shares this width with its label and state.
export const HIDDEN_WIDTH = 300;
const MOST = 14; // Rows before it scrolls. Half of the next one shows, which says there's more.
export const hiddenHeight = (count) => 2 * (FLOAT_PAD + 1) + ROW * (count > MOST ? MOST + 0.5 : count);

const close = () => closeOverlay(props().overlay);
function pick(tab) {
  close();
  run("tab.select", { id: tab.id });
}

export class HiddenTabs {
  constructor(ids, cx) {
    // Sorted once, as it opens: one that starts to need you meanwhile gets its dot, and no row moves under the pointer.
    const all = panes(),
      live = liveTerminals(),
      here = (spaces().find((s) => s.active)?.tabs ?? []).filter((tab) => ids.includes(tab.id)),
      first = here.filter((tab) => !tab.active && tabFace(tab, all, live).state === "blocked");
    this.ids = [...first, ...here.filter((tab) => !first.includes(tab))].map((tab) => tab.id);
    this.rowId = first[0]?.id ?? here.find((tab) => tab.active)?.id ?? this.ids[0];
    this.at = this.ids.indexOf(this.rowId);
    this.turn = 0;
    this.middle = null; // The tab the middle button went down on.
    this.focus = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.focus.focus();
    if (here.length > MOST) this.scroll.scroll_to_item(this.at);
  }
  tabs() {
    const open = new Map((spaces().find((s) => s.active)?.tabs ?? []).map((tab) => [tab.id, tab]));
    return this.ids.map((id) => open.get(id)).filter(Boolean);
  }

  key(e, tabs, cx) {
    if (pastes(e, cx)) return close(); // A dictation is for the chat.
    if (e.key === "escape") close();
    else if ((e.key === "up" || e.key === "down") && tabs.length) {
      const step = e.key === "down" ? 1 : -1;
      this.at = this.at < 0 ? (step > 0 ? 0 : tabs.length - 1) : (this.at + step + tabs.length) % tabs.length;
      this.rowId = tabs[this.at].id;
      if (tabs.length > MOST) this.scroll.scroll_to_item(this.at);
    } else if (e.key === "enter") {
      if (tabs[this.at]) pick(tabs[this.at]);
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  render(t) {
    const all = panes(),
      live = liveTerminals();
    const tabs = this.tabs(),
      long = tabs.length > MOST;
    // The shape of the menus our panels open (shared/menu.js), its rows' corners level with its own.
    const { box, rim } = lookOf(t),
      corner = nested(box, FLOAT_PAD + 1);
    return shaded(
      v_flex()
        .id("hidden-tabs")
        .map(tipRoom(t, "hidden-tabs", FLOAT_PAD))
        .track_focus(this.focus)
        .w_full()
        .min_h(0)
        .px(FLOAT_PAD)
        .py(FLOAT_CLEAR)
        .rounded(box)
        .border_1()
        .border_color(rim)
        .bg(t.popover)
        .text_size(TEXT)
        .when(long, (el) => el.h(hiddenHeight(tabs.length)))
        .map(panelKeys(t, menuKeys(this, tabs, long ? (i) => this.scroll.scroll_to_item(i) : null)))
        .child(
          div()
            .relative()
            .min_h(0)
            .when(long, (el) => el.h_full())
            .child(
              v_flex()
                .id("hidden-rows")
                .when(long, (el) =>
                  el.size_full().pr(barRoom(t, this.scroll)).overflow_y_scroll().track_scroll(this.scroll),
                )
                .children(
                  tabs.map((tab, i) => {
                    const face = tabFace(tab, all, live),
                      on = i === this.at,
                      id = `hidden-tab-${tab.id}`;
                    return div()
                      .flex_none()
                      .when(i === 0, (el) => el.pt(FLOAT_ENDS))
                      .when(i === tabs.length - 1, (el) => el.pb(FLOAT_ENDS))
                      .child(
                        h_flex()
                          .id(id)
                          .h(ROW)
                          .px(8)
                          .gap(8)
                          .rounded(corner)
                          .items_center()
                          .flex_none()
                          .text_color(t.foreground)
                          .cursor_pointer()
                          .when(on, (el) => el.bg(t.selected))
                          .map(lights(t, id, { radius: corner, ...(on ? picked(t) : {}) }))
                          .on_click(() => pick(tab))
                          // The middle button closes a tab here as it does in the strip, and the list stays for the next one.
                          .on_mouse_down("middle", () => {
                            this.middle = tab.id;
                          })
                          .on_mouse_up("middle", (_e, cx) => {
                            cx.stop_propagation();
                            if (this.middle !== tab.id) return;
                            this.middle = null;
                            if (tabs.length === 1) close();
                            closeTab(tab.id);
                          })
                          .child(
                            h_flex()
                              .size(ICON)
                              .flex_none()
                              .children([picture(face, t.foreground)].filter(Boolean)),
                          )
                          .child(
                            cutName(div().flex_1().min_w(0), face)
                              .id(`${id}-name`)
                              .map(tipOn(t, `${id}-name`, face.name, { cut: TEXT }))
                              .child(face.name),
                          )
                          // In words, as a check here is finished work.
                          .when(tab.active, (el) =>
                            el.child(div().flex_none().text_color(lookOf(t).faint).child("Current")),
                          )
                          .children(
                            [tabMark(t, face)]
                              .filter(Boolean)
                              .map((mark) => h_flex().min_w(ICON).flex_none().justify_center().child(mark)),
                          ),
                      );
                  }),
                ),
            )
            .children(long ? scrollBar(t, "hidden-rows", this.scroll, { right: -FLOAT_PAD, fades: t.popover }) : []),
        ),
      close,
      t,
    );
  }
}
