// The menu a panel's header opens: the session picker and View. The kit's Popover opens it on
// a press, places it, and closes it on Escape or a press outside; this draws the button, the
// rows and the arrow keys.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import {
  LINE_HIGH,
  LINE_TALL,
  TEXT,
  ROW,
  FLOAT_CLEAR,
  FLOAT_ENDS,
  FLOAT_PAD,
  ICON,
  edge,
  lookOf,
  nested,
  raised,
  textStyle,
} from "./look.js";
import { switcher } from "./buttons.js";
import { textEm } from "./lines.js";
import { panelKeys, NO_FILL, lit, pop, NEXT } from "./motion.js";
import { pastes } from "./paste.js";
import { Placing, anchorOf, slideFrom, unzoomed } from "./place.js";
import { barRoom, scrollBar } from "./scroll-bar.js";
import { DRAWN, tipOn } from "./tip.js";

// The most a menu shows before it scrolls: 18 rows, about half of a 1080px-tall window.
const LIST_MAX = 18 * ROW;
// Under a strip of choices that ends a menu, so it has the room it has beside it.
const UNDER_CHOICES = 8;
// The same for rows of two lines: about nine and a half, so the cut one says there are more.
const TALL_MAX = 17 * ROW;

// The room a menu's button takes besides its words: 8px each side, a 4px gap and the chevron.
export const MENU_BUTTON_PX = 2 * 8 + 4 + ICON;

// Whether a row's words open in full where they're cut, and whether its note is with them.
const tells = (row) => Boolean(row.action) && typeof row.label === "string" && !row.tip,
  both = (row) => typeof row.note === "string" && row.note !== "" && !row.end;

// The rows in their groups: a heading starts one, and so does what's under a divider.
const grouped = (rows) =>
  rows.reduce((all, row, i) => {
    if (!i || row.title || rows[i - 1].line) all.push([]);
    all.at(-1).push(row);
    return all;
  }, []);

// An on or off switch, drawn only: the whole row it sits in is what's pressed. Drawn as Herdr's
// own settings draw one, at a row's size, with an outline so one that's off still reads as a switch.
function onOff(on, t) {
  return h_flex()
    .w(28)
    .h(16)
    .p(1)
    .flex_none()
    .rounded(8)
    .border_1()
    .border_color(on ? t.picked : edge(t))
    .bg(on ? t.picked : t.selected)
    .when(on, (e) => e.justify_end())
    .child(
      div()
        .size(12)
        .flex_none()
        .rounded(6)
        .bg(on ? t.accent_foreground : t.muted),
    );
}

// In a menu or a tab's list the row can move or disappear between keys. Keep the highlight on
// that row alone, and never let a previous draw's handler apply the new position to its old rows.
export function menuKeys(menu, rows, reveal = null) {
  if (menu.at >= 0 && rows[menu.at]?.id !== menu.rowId) {
    menu.at = rows.findIndex((row) => row.id === menu.rowId);
    if (menu.at >= 0) reveal?.(menu.at);
  }
  const turn = ++menu.turn;
  return (e, cx) => {
    if (turn !== menu.turn) return cx.stop_propagation();
    menu.key(e, rows, cx);
  };
}

// One open menu's state. A panel makes each in init(), since the focus handle is made there.
export class Menu {
  constructor(id, cx) {
    this.id = id;
    this.open = false;
    this.at = -1; // The row the arrow keys are on; none until one is pressed.
    this.aim = null; // Which of a row's choices they're on, where it isn't the picked one.
    this.turn = 0;
    this.up = true; // Whether it has come all the way in.
    this.held = false; // Whether it has had the keyboard since it opened.
    this.box = null; // Where its button is, from the press that opened it.
    this.shutAt = 0; // When it last closed.
    this.placing = new Placing();
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
  }

  // `cx` is null for one closed in the middle of a draw, where Herdr takes no word of another one: this draw has it closed already.
  setOpen(open, cx) {
    this.turn++;
    this.open = open;
    this.at = -1;
    this.held = false;
    this.placed = false;
    this.placing.clear();
    if (open) this.motion?.over.clear(); // Herdr never says the pointer left what an open menu covers, so it would stay lit after.
    if (!open) this.shutAt = Date.now();
    this.up = !open; // Drawn a step away first, then it drops into place. Closing is at once.
    if (open)
      cx.timer.after(NEXT, (cx) => {
        this.up = true;
        this.placing.settle();
        cx.notify();
      });
    cx?.notify();
  }

  // A panel's timer calls this. An open menu holds the keyboard, so one that has lost it was left
  // behind, like by a switch to another tab, and would be open again on the way back.
  closeIfLeft(cx) {
    if (!this.open) return;
    if (this.handle.is_focused()) this.held = true;
    else if (this.held) this.setOpen(false, cx);
  }

  // Picking a row closes the menu, except a switch, since more than one is often changed at once, and one that says it stays.
  choose(row, cx) {
    if (row?.choices) return this.pick(row, this.aim ?? row.picked, cx);
    if (!row?.action) return;
    if (row.on === undefined && !row.stays) this.setOpen(false, cx);
    row.action(cx);
    cx.notify();
  }

  pick(row, id, cx) {
    if (!row.choices.some((one) => one.id === id && !one.off)) return;
    this.setOpen(false, cx);
    row.pick(id, cx);
    cx.notify();
  }

  // Every key stops here, so none reaches the panel behind the menu, like Ctrl+P. A paste is for the chat.
  key(e, rows, cx) {
    if (pastes(e, cx)) {
      this.setOpen(false, cx);
      return;
    }
    cx.stop_propagation();
    if (rows.length && (e.key === "up" || e.key === "down")) {
      this.at =
        this.at < 0
          ? e.key === "down"
            ? 0
            : rows.length - 1
          : (this.at + (e.key === "down" ? 1 : rows.length - 1)) % rows.length;
      this.rowId = rows[this.at].id;
      this.aim = null;
      this.scroll.scroll_to_item(this.at);
    } else if (rows[this.at]?.choices && (e.key === "left" || e.key === "right")) {
      const { choices, picked } = rows[this.at],
        open = choices.filter((one) => !one.off),
        from = open.findIndex((one) => one.id === (this.aim ?? picked)),
        next = e.key === "right" ? from + 1 : Math.max(from, 0) - 1;
      this.aim = open.at(next % open.length)?.id ?? null;
    } else if (e.key === "enter" && this.at >= 0) this.choose(rows[this.at], cx);
    else if (e.key === "escape") this.setOpen(false, cx);
    cx.notify();
  }

  // `face` is what the button shows before its chevron, or on its own in a square when `icon` is true, or as wide as it says. Each row is { id, label, action } and any
  // of: `lead` (drawn in a 14px slot before every label of its group, or as wide as the look's `lead` says), `note` (dim words after it), `mark` (its state, in a slot at the end), `count`,
  // `checked` (the one picked), `on` (a switch, true or false), `stays` (the menu stays open once it is picked, to try the next one), `title` (a heading over it),
  // `line` (a divider under it) and `tip`. For a row that needs two lines, `under` is what's under its label, `end` a few dim words at the label's end, and `here` fills it, for the one you're at, which the list opens at. A row with no `action` only says something. `align` "right" lines the menu's right edge up with the button's, and `tint` fills the button.
  // A row of a few choices that a picture says each, as a switch, has `choices` and `picked` as `switcher` has them, and `pick` in place of `action`.
  // One that isn't a list, like a month to pick a day from, has no rows and says what it `draws` in the same box, and how `tall` that is.
  // `high` is how high the button is, where a row has less room than most.
  // `beside` is what stands before the button in one shape with it, like the name it's the arrow of. The menu starts at the left edge of the whole, and a
  // press there is that part's own. The whole is what Herdr hangs the menu from: one pulled left by a margin instead is drawn outside the box Herdr goes
  // by, so a press on most of its rows counted as one beside it and only shut it (2026-12-31).
  /**
   * @typedef {{ id: string, label: unknown, action?: (cx) => void, lead?: unknown, note?: string, mark?: unknown,
   *   count?: number, checked?: boolean, on?: boolean, stays?: boolean, title?: string | null, line?: boolean,
   *   tip?: unknown, under?: string, end?: unknown, here?: boolean, choices?: { id: string, label: string, icon?: string, tip?: unknown, off?: boolean }[],
   *   picked?: string, pick?: (id: string, cx) => void }} MenuRow
   * @typedef {{ width: number, tip?: unknown, align?: "left" | "right", icon?: boolean | number, tint?: string | null,
   *   draws?: (() => unknown) | null, tall?: number, high?: number, lead?: number, beside?: import("gpui-kit").NativeElement[] }} MenuLook
   */
  render(t, face, /** @type {MenuRow[]} */ rows, /** @type {MenuLook} */ look) {
    const {
      width,
      tip,
      align = "left",
      icon = false,
      tint = null,
      draws = null,
      tall = 0,
      high = ROW,
      lead = ICON,
      beside = [],
    } = look;
    this.motion = t.motion;
    if (this.open && !this.placed) {
      this.placed = true;
      if (rows.some((row) => row.under))
        this.scroll.scroll_to_item(
          Math.max(
            0,
            rows.findIndex((row) => row.here),
          ),
        );
    }
    const boxed = (/** @type {import("gpui-kit").MouseButtonEvent} */ { bounds }) => {
      if (bounds) this.box = bounds;
    };
    const button = lit(t, `${this.id}-button`, h_flex(), { color: this.open ? NO_FILL : t.hover })
      .h(high)
      .when(Boolean(icon), (e) => e.w(icon === true ? ROW : icon).justify_center())
      .when(!icon, (e) => e.px(8).gap(4))
      .flex_none()
      .items_center()
      .cursor_pointer()
      .on_mouse_down("left", boxed)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .map(textStyle.label)
      .text_color(this.open || tint ? t.foreground : t.muted)
      .when(this.open || Boolean(tint), (e) => e.bg(this.open ? t.selected : tint))
      .hover((s) => s.text_color(t.foreground))
      .when(Boolean(tip) && !this.open, (e) => e.map(tipOn(t, `${this.id}-button`, tip)))
      .child(face)
      .when(!icon, (e) => e.child(svg("mods/tc-docs/chevron-down.svg").size(ICON).flex_none().text_color(t.dim)));
    const whole = beside.length
      ? h_flex()
          .flex_none()
          .items_center()
          .on_mouse_down("left", boxed) // Heard after the button's own.
          .child(
            h_flex()
              .flex_none()
              .items_center()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .children(beside),
          )
          .child(button)
      : button;
    // Under its button, or over it where there's more room, with their edges lined up (place.js).
    const { drop } = lookOf(t),
      most = (tall || (rows.some((row) => row.under) ? TALL_MAX : LIST_MAX)) + 2 * (FLOAT_CLEAR + FLOAT_ENDS + 1);
    const at = this.open
      ? this.placing.at(this.id, unzoomed(this.box), width, most, "below", { end: align === "right", gap: drop })
      : { side: "below", end: align === "right" };
    return Popover.new(this.id)
      .anchor(anchorOf(at))
      .open(this.open)
      .track_focus(this.handle)
      .on_open_change((open, cx) => this.setOpen(open, cx))
      .trigger(whole)
      .when(this.open, (e) => e.content(this.list(t, rows, width, at, draws?.(), lead)));
  }

  list(t, rows, width, at = { side: "below", sure: true }, drawn = null, lead = ICON) {
    // Only a group with an icon in it has a column for those, or its words would stand in from their heading for nothing.
    const led = new Set(grouped(rows).flatMap((group) => (group.some((row) => row.lead) ? group : [])));
    const { box, line, rim, faint, drop } = lookOf(t),
      over = at.side === "above",
      corner = nested(box, FLOAT_PAD + 1); // Its padding and its own line in from the edge.
    // It holds the focus the popover hands over on opening, so the arrow keys reach it.
    const list = pop(v_flex(), this.up, at.sure ? slideFrom(at.side, 4) : {})
      .id(`${this.id}-list`)
      .map(
        this.placing.measures(
          this.id,
          () => !this.up,
          (cx) => cx.notify(),
        ),
      )
      .track_focus(this.handle)
      .w(width)
      .when(!over, (e) => e.mt(drop))
      .px(FLOAT_PAD)
      .py(FLOAT_CLEAR)
      .rounded(box)
      .border_1()
      .border_color(rim)
      .bg(t.popover)
      .map(raised.menu)
      .text_size(TEXT)
      .line_height(LINE_TALL)
      .text_color(t.foreground)
      .map(
        panelKeys(
          t,
          menuKeys(this, rows, (i) => this.scroll.scroll_to_item(i)),
        ),
      )
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .child(
        div()
          .relative()
          .child(
            v_flex()
              .id(`${this.id}-rows`)
              .max_h((rows.some((row) => row.under) ? TALL_MAX : LIST_MAX) + 2 * FLOAT_ENDS)
              .pr(barRoom(t, this.scroll))
              .overflow_y_scroll()
              .track_scroll(this.scroll)
              // One child a row, title and divider included, so the arrow keys scroll to the right one.
              .children(
                rows.map((row, i) =>
                  v_flex()
                    .flex_none()
                    .when(i === 0, (e) => e.pt(FLOAT_ENDS))
                    .when(i === rows.length - 1, (e) => e.pb(FLOAT_ENDS + (row.choices ? UNDER_CHOICES : 0)))
                    .when(Boolean(row.title), (e) =>
                      e.child(div().px(8).pt(4).pb(2).text_color(faint).child(row.title)),
                    )
                    .when(Boolean(row.choices), (e) =>
                      e.child(
                        h_flex()
                          .id(row.id)
                          .h(ROW)
                          .px(8)
                          .child(
                            switcher(row.id, row.choices, row.picked, t, (id, cx) => this.pick(row, id, cx), {
                              wide: width - 2 * (1 + FLOAT_PAD + 8),
                              aimed: i === this.at ? (this.aim ?? row.picked) : null,
                            }),
                          ),
                      ),
                    )
                    .when(!row.choices, (e) =>
                      e.child(
                        (row.action
                          ? lit(t, row.id, h_flex(), { radius: corner, color: i === this.at ? NO_FILL : t.hover })
                          : h_flex().id(row.id)
                        )
                          .when(!row.under, (e) => e.h(ROW).items_center())
                          .when(Boolean(row.under), (e) => e.py(4).items_start())
                          .px(8)
                          .gap(8)
                          .rounded(corner)
                          .when(i === this.at || Boolean(row.here), (e) => e.bg(t.selected))
                          .when(Boolean(row.action), (e) =>
                            e.cursor_pointer().on_click((_e, cx) => this.choose(row, cx)),
                          )
                          .when(!row.action, (e) => e.text_color(faint))
                          .when(Boolean(row.tip), (e) => e.map(tipOn(t, row.id, row.tip)))
                          .when(led.has(row), (e) =>
                            e.child(
                              h_flex()
                                .w(lead)
                                .when(Boolean(row.under), (slot) => slot.h(LINE_HIGH))
                                .flex_none()
                                .items_center()
                                .justify_center()
                                .when(Boolean(row.lead), (slot) => slot.child(row.lead)),
                            ),
                          )
                          .child(
                            ((label) =>
                              row.under
                                ? v_flex()
                                    .flex_1()
                                    .min_w(0)
                                    .child(label)
                                    .child(h_flex().min_w(0).text_color(t.muted).child(row.under))
                                : label.flex_1())(
                              h_flex()
                                .min_w(0)
                                .gap(8)
                                // A long label pushes its note out altogether, so then one tooltip has both.
                                .when(tells(row) && both(row), (e) =>
                                  e.map(
                                    tipOn(
                                      t,
                                      `${row.id}-label`,
                                      { title: row.label, under: row.note },
                                      { cut: TEXT, px: (textEm(row.label) + textEm(row.note)) * TEXT * DRAWN + 8 },
                                    ),
                                  ),
                                )
                                .child(
                                  div()
                                    .min_w(0)
                                    .truncate()
                                    .child(row.label)
                                    .when(tells(row) && !both(row), (e) =>
                                      e.map(tipOn(t, `${row.id}-label`, row.label, { cut: TEXT })),
                                    ),
                                )
                                .when(Boolean(row.note), (e) =>
                                  e.child(
                                    div()
                                      .min_w(0)
                                      .flex_shrink(1000)
                                      .truncate()
                                      .text_ellipsis_middle()
                                      .text_color(faint)
                                      .child(row.note),
                                  ),
                                )
                                .when(Boolean(row.end), (e) =>
                                  e.child(div().flex_none().ml_auto().text_color(t.muted).child(row.end)),
                                ),
                            ),
                          )
                          .when(Boolean(row.count), (e) =>
                            e.child(div().flex_none().text_color(t.unread).child(row.count)),
                          )
                          .when(Boolean(row.mark), (e) =>
                            e.child(h_flex().w(14).flex_none().items_center().justify_center().child(row.mark)),
                          )
                          .when(row.on !== undefined, (e) => e.child(onOff(row.on, t)))
                          // Only where there's a check, so a count ends where the switches do. A menu that stays open as you pick keeps the room, or a cut
                          // name would be cut elsewhere under the pointer.
                          .when(Boolean(row.checked) || (row.stays && row.checked === false), (e) =>
                            e.child(
                              div()
                                .w(ICON)
                                .flex_none()
                                .when(Boolean(row.checked), (slot) =>
                                  slot.child(svg("mods/tc-docs/check.svg").size(ICON)),
                                ),
                            ),
                          ),
                      ),
                    )
                    .when(Boolean(row.line), (e) => e.child(div().mx(8).my(5).h(1).bg(line))),
                ),
              ),
          )
          .children(scrollBar(t, `${this.id}-rows`, this.scroll, { right: -FLOAT_PAD, fades: t.popover })),
      )
      .when(Boolean(drawn), (e) => e.child(drawn));
    return over ? div().pb(drop).child(list) : list; // A margin under it isn't counted in where it opens.
  }
}
