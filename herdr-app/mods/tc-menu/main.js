// Modified by tc from Herdr's menu, new-menu and sheet-side's space menu (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo). One menu for all four:
// a right-click on a terminal, a tab or a space, and the row of tabs' + button. What each lists is Herdr's, in
// items.js. Changes here:
// - All are drawn as the menus our panels open are (shared/menu.js), in the look our mods share (shared/look.js):
//   Herdr's have three row heights, three text sizes and dividers that touch the row above.
// - The arrow keys and Enter work in the + menu too, and no row starts out lit, since a lit one reads as pointed at.
// - Closing a pane, a tab or a space asks first while an agent in it is working or waits on you, and so does removing a worktree (shared/close-tab.js).
// - A space's menu is told by the sidebar whether it's a worktree, so its rows don't come in after it opens.
//
// props: { tab: "pane" | "strip" | "tab" | "space" | "new" | "copy" | "page" | "strap" | "stills" | "agent" | "failure" | "change" | "read" | "decided" | "doc" | "pull" | "pull-link" | "hidden", target }, as Herdr gives a terminal's. "copy" is ours, for what a
// tooltip can only show (offersCopy in shared/open-menu.js), "strip" for a pane's, from the strip over it (tc-pane), and "page" for where one of our pages goes (shared/page-buttons.js), and "strap" for a session alone in its tab (tc-tabs), and "agent", "failure", "change", "read" and "decided" for an agent's row in the sidebar, a failed push's, one's under Unpushed, a doc's under Reads an answered question's, and an open doc's tab, and "pull" and "hidden" for a pull request's and the repos put away.

import { View, div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { closeOverlay, knownAgents, props, shared, spaces, theme } from "herdr";
import { setShared } from "./shared/one-read.js";
import {
  agentRows,
  checkoutOf,
  copyRows,
  docTabRows,
  changeRows,
  failureRows,
  hiddenRows,
  newRows,
  paneRows,
  placeRows,
  pullLinkRows,
  pullRows,
  readRows,
  decidedRows,
  spaceRows,
  stillRows,
  strapRows,
  tabRows,
} from "./items.js";
import {
  LINE_TALL,
  FLOAT_CLEAR,
  FLOAT_ENDS,
  FLOAT_PAD,
  ICON,
  ROW,
  TEXT,
  dress,
  lookOf,
  nested,
  FADE,
} from "./shared/look.js";
import { panelKeys, Motion, NO_FILL, foldArrow, lights } from "./shared/motion.js";
import { shaded } from "./shared/open-menu.js";
import { pastes } from "./shared/paste.js";
import { barRoom, scrollBar } from "./shared/scroll-bar.js";
import { DEFAULT_COLOR, PALETTE, markFill } from "./shared/space-colors.js";
import { tipOn } from "./shared/tip.js";

// The last agents each computer reported, shown at once while it's asked again.
const KNOWN = "new-menu.agents";
const MOST = 640; // How tall before it scrolls.
const SWATCH = 26;
const HERDRS = 9; // The corners of the frame Herdr puts around a terminal's menu, which a layout's own can't leave off.
const chrome = (name) =>
  svg(name.includes("/") ? name : `mods/tc-docs/${name}.svg`)
    .size(ICON)
    .flex_none();

export default class Menu extends View {
  init(_props, cx) {
    const { tab, target } = props() ?? {};
    this.motion = new Motion();
    this.on = null;
    this.colors = false;
    this.swatch = -1; // The row the arrow keys are on, by its id since rows can still come in, and the color.
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.git = target?.git ?? null;
    this.agents = [];
    if (tab === "space" && target?.git === undefined)
      cx.spawn(async (cx) => {
        this.git = await checkoutOf(target.id).catch(() => null);
        cx.notify();
      });
    if (tab !== "new") return;
    const machine = spaces().find((space) => space.active)?.machine,
      where = machine ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    cx.spawn(async (cx) => {
      try {
        this.agents = await knownAgents({ on: machine });
        setShared(KNOWN, { ...shared(KNOWN), [where]: this.agents });
      } catch {
        this.failed = true;
      }
      cx.notify();
    });
  }

  rows(t) {
    const { tab, target = {} } = props() ?? {};
    return tab === "new"
      ? newRows(t, this.agents, this.failed)
      : tab === "tab"
        ? tabRows(target)
        : tab === "doc"
          ? docTabRows(target)
          : tab === "copy"
            ? copyRows(target)
            : tab === "space"
              ? spaceRows(target, this.git)
              : tab === "page"
                ? placeRows(target)
                : tab === "strap"
                  ? strapRows(target)
                  : tab === "stills"
                    ? stillRows(t)
                    : tab === "agent"
                      ? agentRows(target)
                      : tab === "failure"
                        ? failureRows(t, target)
                        : tab === "change"
                          ? changeRows(target)
                          : tab === "read"
                            ? readRows(target)
                            : tab === "decided"
                              ? decidedRows(target)
                              : tab === "pull"
                                ? pullRows(t, target)
                                : tab === "pull-link"
                                  ? pullLinkRows(t, target)
                                  : tab === "hidden"
                                    ? hiddenRows()
                                    : paneRows(target);
  }

  choose(row, cx) {
    if (!row || row.off) return;
    if (row.colors) {
      this.showColors(!this.colors, cx);
      return;
    }
    if (row.copies) cx.write_to_clipboard(row.copies);
    closeOverlay(props().overlay);
    row.go?.(cx);
  }
  paint(color) {
    const id = props().target.id;
    closeOverlay(props().overlay);
    if (spaces().some((space) => space.id === id))
      setShared("space.colors", { ...shared("space.colors"), [id]: color });
  }

  key(e, rows, cx) {
    if (pastes(e, cx)) return closeOverlay(props().overlay); // A dictation is for the chat.
    const step = { up: -1, down: 1, left: -1, right: 1 }[e.key],
      { control, alt, platform } = e.modifiers ?? {};
    if (e.key === "escape") {
      if (this.colors) this.showColors(false, cx);
      else closeOverlay(props().overlay);
    } else if (e.key === "up" || e.key === "down") {
      if (this.colors) this.showColors(false, cx);
      if (!rows.some((row) => !row.off)) return;
      const from = rows.findIndex((row) => row.id === this.on);
      let at = from < 0 && step < 0 ? 0 : from;
      do at = (at + step + rows.length) % rows.length;
      while (rows[at].off);
      this.on = rows[at].id;
      this.scroll.scroll_to_item(at);
    } else if (step && this.colors)
      this.swatch =
        this.swatch < 0 ? (step > 0 ? 0 : PALETTE.length - 1) : (this.swatch + step + PALETTE.length) % PALETTE.length;
    else if (e.key === "enter") {
      if (this.colors && this.swatch >= 0) this.paint(PALETTE[this.swatch][0]);
      else
        this.choose(
          rows.find((row) => row.id === this.on),
          cx,
        );
    } else if (!control && !alt && !platform && rows.some((row) => row.digit === e.key))
      this.choose(
        rows.find((row) => row.digit === e.key),
        cx,
      );
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  color() {
    return shared("space.colors")?.[props().target.id] ?? DEFAULT_COLOR;
  }
  showColors(open, cx) {
    this.colors = open;
    this.swatch = -1;
    this.motion.fold("colors", open, cx);
    cx.notify();
  }
  swatches(t, corner) {
    const now = this.color();
    return h_flex()
      .h(ROW + 4)
      .pl(4)
      .gap(2)
      .items_center()
      .children(
        PALETTE.map(([color, name], i) => {
          const id = `swatch-${color}`,
            on = i === this.swatch;
          return h_flex()
            .id(id)
            .size(SWATCH)
            .items_center()
            .justify_center()
            .rounded(corner)
            .cursor_pointer()
            .when(on, (el) => el.bg(t.selected))
            .map(lights(t, id, { radius: corner, color: on ? NO_FILL : t.hover }))
            .on_click(() => this.paint(color))
            .child(
              h_flex()
                .size(16)
                .items_center()
                .justify_center()
                .rounded(4)
                .bg(markFill(t, color))
                .when(color === now, (el) => el.child(chrome("check").size(11).text_color(t.chrome))),
            )
            .map(tipOn(t, id, name));
        }),
      );
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx)),
      rows = this.rows(t),
      { box, line, rim, faint } = lookOf(t),
      framed = (props()?.tab ?? "pane") === "pane"; // Herdr opens that one, and `openMenu` every other, with no frame.
    const corner = nested(framed ? HERDRS : box, FLOAT_PAD + 1); // Its padding and the line around it in from the edge.
    const menu = v_flex()
      .id("tc-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .max_h(MOST)
      .px(FLOAT_PAD)
      .py(FLOAT_CLEAR)
      .when(!framed, (el) => el.rounded(box).border_1().border_color(rim))
      .bg(t.popover)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .text_color(t.foreground)
      .map(panelKeys(t, (e, cx) => this.key(e, rows, cx)))
      .child(
        v_flex()
          .relative()
          .min_h(0)
          .child(
            v_flex()
              .id("tc-menu-rows")
              .min_h(0)
              .pr(barRoom(t, this.scroll))
              .overflow_y_scroll()
              .track_scroll(this.scroll)
              .children(
                rows.map((row, i) => {
                  const on = row.id === this.on,
                    id = `menu-${row.id}`;
                  // One child a row, its heading and divider included, so the arrow keys scroll to the right one.
                  return v_flex()
                    .flex_none()
                    .when(i === 0, (el) => el.pt(FLOAT_ENDS))
                    .when(i === rows.length - 1, (el) => el.pb(FLOAT_ENDS))
                    .when(Boolean(row.line), (el) => el.child(div().mx(8).my(5).h(1).bg(line)))
                    .when(Boolean(row.title), (el) =>
                      el.child(div().px(8).pt(8).pb(4).text_color(faint).truncate().child(row.title)),
                    )
                    .child(
                      h_flex()
                        .id(id)
                        .h(ROW)
                        .px(8)
                        .gap(8)
                        .items_center()
                        .rounded(corner)
                        .when(on, (el) => el.bg(t.selected))
                        .when(Boolean(row.off), (el) => el.text_color(faint))
                        .when(!row.off, (el) =>
                          el
                            .cursor_pointer()
                            .map(lights(t, id, { radius: corner, color: on ? NO_FILL : t.hover }))
                            .on_click((_e, cx) => {
                              this.on = row.id;
                              this.choose(row, cx);
                            }),
                        )
                        .when(Boolean(row.colors), (el) =>
                          el.child(
                            h_flex()
                              .size(ICON)
                              .flex_none()
                              .justify_center()
                              .child(div().size(10).rounded(3).bg(markFill(t, this.color()))),
                          ),
                        )
                        .when(Boolean(row.icon), (el) =>
                          el.child(
                            h_flex()
                              .size(ICON)
                              .flex_none()
                              .when(Boolean(row.off), (slot) => slot.opacity(FADE.off))
                              .child(typeof row.icon === "string" ? chrome(row.icon).text_color(t.muted) : row.icon),
                          ),
                        )
                        .child(div().flex_1().min_w(0).truncate().child(row.label))
                        .when(Boolean(row.hint), (el) => el.child(div().flex_none().text_color(faint).child(row.hint)))
                        .when(Boolean(row.picked), (el) =>
                          el.child(chrome("check").flex_none().text_color(t.foreground)),
                        )
                        .when(Boolean(row.colors), (el) =>
                          el.child(
                            div()
                              .flex_none()
                              .text_color(faint)
                              .child(foldArrow(t, "colors-arrow", this.colors)),
                          ),
                        ),
                    )
                    .when(Boolean(row.colors), (el) =>
                      el.children(this.motion.folded("colors", this.colors, () => [this.swatches(t, corner)])),
                    );
                }),
              ),
          )
          .children(scrollBar(t, "tc-menu-rows", this.scroll, { right: -FLOAT_PAD, fades: t.popover })),
      );
    return framed ? menu : shaded(menu, () => closeOverlay(props().overlay), t);
  }
}
