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
import { BUSY, solidButton, textButton } from "./shared/buttons.js";
import { CloseCheck, UNDER, actionOf, asking } from "./shared/close-check.js";
import { closing, stillSends } from "./shared/close-tab.js";
import { bindTab, INSIDE, dialog, nextStop, ringed, shut } from "./shared/dialog.js";
import { field } from "./shared/field.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { ICON, ROW, dress, lookOf, distance } from "./shared/look.js";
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
const SLIP_MS = 300,
  SLOW_MS = 500; // How long the last look at what's typed can take before the button shows it waits.
// One still held down from what opened the box isn't an answer to it.
const PRESSES = new Set(["enter", "space"]);
const STEPS = { tab: 1, right: 1, down: 1, left: -1, up: -1 };
const keeps = new KeepTyping("tc-ask");

export default class Ask extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.shown = false;
    this.handle = cx.focus_handle();
    bindTab(cx);
    this.at = Date.now();
    this.scroll = ScrollHandle.new();
    const given = props() ?? {};
    if (given.close) {
      this.on = null;
      this.moved = false;
      this.agents = new Map();
      this.handle.focus();
      this.kept = false; // Whether it stayed open after a press on Close.
      this.look(given, cx);
    } else {
      this.on = "input";
      this.input = InputState.new({ value: given.name ?? "", placeholder: given.placeholder ?? "New name" });
      if (given.name) this.input.set_selected_range({ start: 0, end: given.name.length });
      this.input.on("submit", () => this.save());
      this.input.on("focus", (_e, cx) => {
        keeps.on(this.input, () => false);
        this.on = "input";
        cx.notify();
      });
      this.input.on("blur", () => keeps.off(this.input));
      this.input.focus();
    }
    if (checking()) return;
    if (given.under) asking(given.id, this);
    cx.timer.after(NEXT, (cx) => {
      this.shown = true;
      if (!this.input) this.back();
      cx.notify();
    });
    cx.timer.after(FOCUS_AGAIN, () => this.back());
  }

  // What closing it would lose. One in the middle of the window says already what works there, so it only looks for words typed there.
  look({ close, id, found, under }, cx) {
    this.check = new CloseCheck(close, id, found);
    if (checking() || (under ? found?.said.length : found) || !this.check.sessions().length) return;
    cx.spawn(async (cx) => {
      await (under ? this.check.look(cx) : this.check.read());
      cx.notify();
    });
  }
  // Reads what's typed there as the last thing before it closes. Where anything isn't as it was drawn, it stays open and says so.
  ends(act, drawn, cx) {
    const { close, id } = props(),
      shown = this.drawn,
      answer = (cx) => {
        if (this.over) return;
        if (drawn() === shown) return this.once(() => stillSends(closing(close, id)) || act());
        this.closing = null;
        this.kept = true;
        this.on = "cancel";
        this.at = Date.now();
        cx.notify();
      };
    if (this.closing || Date.now() - this.at < SLIP_MS) return;
    if (!this.check?.hasBoxes()) return answer(cx);
    this.closing = {};
    cx.timer.after(SLOW_MS, (cx) => {
      if (this.closing) this.closing.isSlow = true;
      cx.notify();
    });
    cx.spawn(async (cx) => {
      await this.check.readAgain();
      answer(cx);
    });
  }

  back() {
    if (this.over) return;
    if (!this.input) this.handle.focus();
    else if (this.on === "input") this.input.focus();
  }

  // Herdr calls this as it goes, also for its own Escape, which never comes by here. Whoever left while it read what's typed there doesn't
  // want the session closed.
  close() {
    if (this.input) keeps.forget(this.input);
    this.over = true;
    asking(null, this);
  }
  leave = () => {
    this.once(() => {});
  };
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

  question(t, { close, id, under, shade }, cx) {
    const it = closing(close, id);
    // It closed by itself, or by another key.
    if (!it) {
      if (!this.over) {
        this.over = true;
        cx.timer.after(0, () => {
          shut();
        });
      }
      return div();
    }
    for (const one of it.agents) this.agents.set(one.pane, one);
    const busy = it.agents.length > 0 || it.hq,
      // Under a × there is no list: the title and the line below it say which one it is.
      rows = under
        ? []
        : [...this.agents.values()]
            .filter(({ pane }) => it.panes.includes(pane))
            .map((one) => ({ ...one, done: !it.agents.some(({ pane }) => pane === one.pane) })),
      act = () => (it.command.overlay ? openOverlay(it.command.overlay) : run(it.command.name, it.command.args)),
      // All that's said here and all it goes by. An answer is to this and to nothing that came since.
      drawn = () => {
        const { title, says, action, command } = closing(close, id) ?? {};
        return JSON.stringify([title, says, action, command, this.check?.state()]);
      },
      go = (cx) => this.ends(act, drawn, cx),
      lines =
        under && !busy
          ? [...this.check.lines(), ...(it.also ? [{ says: it.also }] : [])]
          : [{ says: it.says, bad: Boolean(under) }],
      // The question can lie right over what it asked.
      quote = under && it.agents.length === 1 && it.agents[0].state === "blocked" ? it.agents[0].says : null,
      unsent = under && !busy ? [] : (this.check?.unsent() ?? []);
    this.drawn = drawn();
    if (quote) lines.push({ says: `“${quote}”`, isQuote: true });
    lines.push(...unsent);
    if (this.kept) {
      const why = unsent[0] ?? lines.find(({ bad }) => bad) ?? lines.find(({ unsure }) => unsure);
      if (why) why.says = `Kept open. ${why.says}`;
      else lines.unshift({ says: "Kept open, since it changed just now.", bad: true });
    }
    const stops = [...rows.map(({ pane }) => pane), "cancel", "close"];
    // Enter closes it, except where that ends work or loses words, also ones that come while it's open. It never goes back to closing by
    // itself, or an Enter meant for Cancel would close it, and once you've moved the ring it stays where you put it.
    const loses = busy || unsent.length > 0;
    if (!stops.includes(this.on)) this.on = loses || under || this.on ? "cancel" : "close";
    else if (loses && !this.moved) this.on = "cancel";
    const press = {
      cancel: this.leave,
      close: go,
      ...Object.fromEntries(rows.map((one) => [one.pane, () => this.visit(one)])),
    };
    return dialog(t, {
      title: it.title,
      shown: this.shown,
      handle: this.handle,
      ...(under && {
        under: { shade, pad: UNDER.pad },
        // The second half of a double click on the × lands beside it.
        beside: () => Date.now() - this.at >= SLIP_MS && this.leave(),
      }),
      leave: this.leave,
      keys: (e, cx) => {
        if (PRESSES.has(e.key)) {
          if (!e.is_held && Date.now() - this.at >= SLIP_MS) press[this.on](cx);
        } else if (STEPS[e.key]) this.move(stops, e.key === "tab" && e.modifiers?.shift ? -1 : STEPS[e.key]);
        else return false;
        return true;
      },
      body: [
        ...lines.map(({ says, bad, isQuote }, i) =>
          div()
            .mt(i ? 0 : under ? distance.near : distance.ends)
            .text_color(bad ? t.error_words : t.muted)
            .when(Boolean(isQuote), (el) => el.truncate())
            .child(pretty(says)),
        ),
        ...(rows.length ? [this.list(t, rows, it.name)] : []),
      ],
      buttons: [
        ringed(t, this.on === "cancel", textButton("ask-cancel", "Cancel", t, this.leave)),
        ringed(
          t,
          this.on === "close",
          solidButton(
            "ask-close",
            this.closing?.isSlow ? "Closing…" : under ? actionOf(it) : it.action,
            t,
            go,
            this.closing?.isSlow ? BUSY : false,
            busy || lines.some(({ bad }) => bad),
          ),
        ),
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
            .px(distance.side)
            .gap(distance.next)
            .flex_none()
            .items_center()
            .rounded(corner)
            .cursor_pointer()
            .when(on, (el) =>
              el
                .border_2()
                .border_color(t.focus)
                .px(distance.side - 2),
            )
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
      .mt(distance.next)
      .mx(-distance.side)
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
          .mt(distance.blocks)
          .child(field(t, "ask-name", this.input, typing, { search: false })),
        ...(hint ? [div().mt(distance.next).text_color(t.muted).child(pretty(hint))] : []),
      ],
      buttons: [
        ringed(t, this.on === "cancel", textButton("ask-cancel", "Cancel", t, shut)),
        ringed(t, this.on === "save", solidButton("ask-save", action, t, save)),
      ],
    });
  }
}
