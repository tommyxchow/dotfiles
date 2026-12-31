// What we ask in the middle of the window (shared/dialog.js), by the props it's opened with:
// - { close: "tab" | "pane" | "space" | "session" | "worktree", id } asks before closing one (shared/close-tab.js). It lists the agents still at work
//   in it and what each is doing, and a press on one goes there instead. All of it stays true while it's open. One that finishes
//   gets a check and keeps its row, so nothing moves under the pointer, and after the last the button is no longer red.
// - { title, action, command } and maybe { name, own, placeholder, needed } asks for a name (shared/rename.js), which
//   `command` gets as its `name`. `name` is the one it has, `own` what it's called without, and `needed` says it can't be empty.
// The keyboard is always on something with a ring around it: Tab and the arrows move it, Enter presses it, Esc closes.

import { View, div, svg } from "gpui-kit";
import { InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, openOverlay, props, run, theme } from "herdr";
import { appIcon } from "./shared/app-icon.js";
import { solidButton, textButton } from "./shared/buttons.js";
import { closing } from "./shared/close-tab.js";
import { INSIDE, dialog, nextStop, ringed, shut } from "./shared/dialog.js";
import { field } from "./shared/field.js";
import { ICON, ROW, dress, lookOf } from "./shared/look.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { openSession } from "./shared/session-window.js";
import { Motion, NEXT, lights } from "./shared/motion.js";
import { stateMark } from "./shared/work-states.js";
import { pretty } from "./shared/pretty.js";

// Agents before the list scrolls. Half of the next one shows, which says there's more.
const MOST = 5.5;
// When the box takes the keyboard once more, as in Herdr's dialogs: the end of a double-click can take it away. A right-click menu that opened
// it gives it back to the terminal behind as it closes, so a question takes it on its first draw too, or Enter and Escape would go to an agent.
const FOCUS_AGAIN = 600;
// Before this a press on Enter is the second half of a double one, in the menu that opened it, and answers nothing.
const SLIP_MS = 300;
// One still held down from what opened the box isn't an answer to it.
const PRESSES = new Set(["enter", "space"]);
const STEPS = { tab: 1, right: 1, down: 1, left: -1, up: -1 };

export default class Ask extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.shown = false;
    this.handle = cx.focus_handle();
    this.at = Date.now();
    this.scroll = ScrollHandle.new();
    const given = props() ?? {};
    if (given.close) {
      this.on = null;
      this.moved = false;
      this.agents = new Map();
      this.handle.focus();
    } else {
      this.on = "input";
      this.input = InputState.new({ value: given.name ?? "", placeholder: given.placeholder ?? "New name" });
      if (given.name) this.input.set_selected_range({ start: 0, end: given.name.length });
      this.input.on("submit", () => this.save());
      this.input.on("focus", (_e, cx) => {
        this.on = "input";
        cx.notify();
      });
      this.input.focus();
    }
    if (checking()) return;
    cx.timer.after(NEXT, (cx) => {
      this.shown = true;
      if (!this.input) this.back();
      cx.notify();
    });
    cx.timer.after(FOCUS_AGAIN, () => this.back());
  }

  back() {
    if (this.over) return;
    if (!this.input) this.handle.focus();
    else if (this.on === "input") this.input.focus();
  }

  // One press is one answer, however many come before the box is gone.
  once(go) {
    if (this.over) return;
    this.over = true;
    shut();
    go();
  }
  save() {
    const { command, needed } = props(),
      name = this.input.value().trim();
    if (name || !needed) this.once(() => run(command.name, { ...command.args, name }));
  }

  move(stops, step) {
    this.moved = true;
    this.on = nextStop(stops, this.on, step);
    if (this.on === "input") this.input.focus();
    else this.handle.focus();
    const at = stops.indexOf(this.on);
    if (at < stops.length - 2) this.scroll.scroll_to_item(at); // Every stop before the two buttons is an agent, or the name.
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx)),
      given = props() ?? {};
    return given.close ? this.question(t, given, cx) : this.naming(t, given);
  }

  question(t, { close, id }, cx) {
    const it = closing(close, id);
    // It closed by itself, or by another key.
    if (!it) {
      if (!this.over) {
        this.over = true;
        cx.timer.after(0, shut);
      }
      return div();
    }
    for (const one of it.agents) this.agents.set(one.pane, one);
    const busy = it.agents.length > 0 || it.hq,
      rows = [...this.agents.values()]
        .filter(({ pane }) => it.panes.includes(pane))
        .map((one) => ({ ...one, done: !it.agents.some(({ pane }) => pane === one.pane) })),
      go = () =>
        this.once(() => (it.command.overlay ? openOverlay(it.command.overlay) : run(it.command.name, it.command.args)));
    const stops = [...rows.map(({ pane }) => pane), "cancel", "close"];
    // Enter closes it, except where that ends work, also work that starts while it's open. It never goes back to closing by
    // itself, or an Enter meant for Cancel would close it, and once you've moved the ring it stays where you put it.
    if (!stops.includes(this.on)) this.on = busy || this.on ? "cancel" : "close";
    else if (busy && !this.moved) this.on = "cancel";
    const press = {
      cancel: shut,
      close: go,
      ...Object.fromEntries(rows.map((one) => [one.pane, () => this.visit(one)])),
    };
    return dialog(t, {
      title: it.title,
      shown: this.shown,
      handle: this.handle,
      keys: (e) => {
        if (PRESSES.has(e.key)) {
          if (!e.is_held && Date.now() - this.at >= SLIP_MS) press[this.on]();
        } else if (STEPS[e.key]) this.move(stops, e.key === "tab" && e.modifiers?.shift ? -1 : STEPS[e.key]);
        else return false;
        return true;
      },
      body: [
        div().mt(6).text_color(t.muted).child(pretty(it.says)),
        ...(rows.length ? [this.list(t, rows, it.name)] : []),
      ],
      buttons: [
        ringed(t, this.on === "cancel", textButton("ask-cancel", "Cancel", t, shut)),
        ringed(t, this.on === "close", solidButton("ask-close", it.action, t, go, false, busy)),
      ],
    });
  }
  visit({ pane, bare }) {
    this.once(() => (bare ? openSession(pane) : run("pane.focus", { pane })));
  }

  // Its rows reach a little past the words, so an icon stands where the words start. The arrow says a press goes there,
  // where a tooltip would cover the agent above it.
  list(t, rows, named) {
    const { corner, faint } = lookOf(t),
      tall = Math.min(rows.length, MOST) * ROW;
    const list = v_flex()
      .id("ask-agents")
      .size_full()
      .overflow_y_scroll()
      .track_scroll(this.scroll)
      .children(
        rows.map((one) => {
          const id = `ask-${one.pane}`,
            same = rows.length === 1 && named === one.name; // Its name is right above then.
          const says = one.done
              ? "Finished"
              : (one.says ?? (same ? (one.state === "blocked" ? "Needs you" : "Working") : null)),
            on = this.on === one.pane;
          return h_flex()
            .id(id)
            .relative()
            .h(ROW)
            .px(8)
            .gap(8)
            .flex_none()
            .items_center()
            .rounded(corner)
            .cursor_pointer()
            .when(on, (el) => el.border_2().border_color(t.focus).px(6))
            .map(lights(t, id, { radius: corner }))
            .accessibility_label(`Go to ${one.name}`)
            .on_click(() => this.visit(one))
            .child(
              h_flex()
                .size(ICON)
                .flex_none()
                .children([appIcon(one.app, ICON, t)].filter(Boolean)),
            )
            .when(!same, (el) =>
              el.child(
                div()
                  .flex_none()
                  .max_w(says ? INSIDE / 2 : INSIDE - 60)
                  .truncate()
                  .child(one.name),
              ),
            )
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_color(faint)
                .child(says ?? ""),
            )
            .child(
              h_flex()
                .w(ICON)
                .flex_none()
                .justify_center()
                .child(stateMark(t, one.done ? "done" : one.state)),
            )
            .child(
              svg("mods/tc-docs/arrow-right.svg")
                .size(ICON)
                .flex_none()
                .text_color(on || this.motion.has(id) ? t.foreground : faint),
            );
        }),
      );
    return div()
      .relative()
      .mt(10)
      .mx(-8)
      .h(tall)
      .flex_none()
      .child(list)
      .children(scrollBar(t, "ask-agents", this.scroll, { right: -8, fades: t.popover }));
  }

  naming(t, { hint, title = "Name", action = "Save" }) {
    // Herdr's check draws it with no props.
    const stops = ["input", "cancel", "save"],
      typing = this.on === "input",
      save = () => this.save();
    return dialog(t, {
      title,
      shown: this.shown,
      handle: this.handle,
      pressed: (cx) => cx.timer.after(0, () => this.back()),
      keys: (e) => {
        if (e.key === "tab") this.move(stops, e.modifiers?.shift ? -1 : 1);
        else if (typing) return false; // Everything else is the box's own.
        else if (PRESSES.has(e.key)) {
          if (!e.is_held) ({ cancel: shut, save })[this.on]();
        } else if (STEPS[e.key]) this.move(stops, STEPS[e.key]);
        else return false;
        return true;
      },
      body: [
        div()
          .mt(12)
          .child(field(t, "ask-name", this.input, typing, { search: false })),
        ...(hint ? [div().mt(8).text_color(t.muted).child(pretty(hint))] : []),
      ],
      buttons: [
        ringed(t, this.on === "cancel", textButton("ask-cancel", "Cancel", t, shut)),
        ringed(t, this.on === "save", solidButton("ask-save", action, t, save)),
      ],
    });
  }
}
