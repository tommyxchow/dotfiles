// The bar over a session that a doc's next step was typed into (shared/type-into.js), whose Send presses Enter and marks it done.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, hc, props, run } from "herdr";
import { focused } from "./shared/one-read.js";
import { COPIED, NAME_MAX, find, left, typed } from "./shared/type-into.js";
import { BUSY, iconButton, solidButton } from "./shared/buttons.js";
import { boxOf, inTheWay } from "./shared/deliver.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { named, namedPx, programAt } from "./shared/session-line.js";
import { called } from "./shared/session-name.js";
import { FLOAT_PAD, TEXT, WORDS_TALL, lookOf, textStyle } from "./shared/look.js";
export { typeInto } from "./shared/type-into.js";

// The bar, with the room around its buttons that every bar that floats has. It goes once the words have left the box, the session is
// left, or nothing has come of it for a while. Only its own Send marks the doc done: a session can start working for many reasons, so
// after Enter there its next verdict says so.
const LOOK_EVERY_MS = 3000,
  STAYS_MS = 120_000,
  FAILED = "Couldn't press Enter in";
export class SendBar {
  constructor(cx) {
    const { to, doc, said, copied } = props();
    this.to = to;
    this.doc = doc;
    this.said = said;
    this.copied = copied;
    this.tab = focused()?.tab;
    this.busy = this.status() === "working";
    this.opened = Date.now();
    cx.timer.every(200, () => {
      if (this.gone) return;
      const status = this.status(),
        started = status === "working" && !this.busy;
      this.busy = status === "working";
      // At a permission prompt Send would answer it.
      if (started || !status || status === "blocked" || left(this.to.address, this.tab)) return this.close();
      if (Date.now() - this.opened > STAYS_MS && !this.sending) this.close();
    });
    cx.timer.every(LOOK_EVERY_MS, () => this.look());
  }
  // A busy session takes the words with no change of its own, so what's in its box says they've gone.
  async look() {
    if (this.gone || this.looking) return;
    this.looking = true;
    const box = await boxOf(this.to.address);
    this.looking = false;
    if (box === "empty" && !this.sending) this.close();
  }
  status() {
    const k = find(this.to.address);
    return k && (k.status ?? "idle");
  }
  close() {
    if (this.gone) return;
    this.gone = true;
    closeOverlay(props().overlay);
  }
  // The doc has been answered; its session changes the verdict when it gets to it. `doc` is { path,
  // hash } as it was typed, so a doc saved since, which may ask something new, isn't marked done.
  sent() {
    try {
      run(`tc-docs.step-sent=${JSON.stringify(this.doc)}`);
    } finally {
      this.close();
    }
  }

  async send(cx) {
    // A double click on the button that opened this isn't a yes to sending.
    if (this.gone || this.sending || [null, "blocked"].includes(this.status()) || Date.now() - this.opened < 500)
      return;
    // Another session can have come up in its pane since the bar last looked.
    if (left(this.to.address, this.tab)) return this.close();
    this.sending = true;
    cx.notify();
    // Claude Code keeps an Enter for later while the words are open in an editor, and then sends them half written.
    // An agent with no box to read gets its Enter as it always did.
    const found = await inTheWay(this.to.address),
      box = found === "none" ? null : found;
    if (box || this.gone || left(this.to.address, this.tab) || [null, "blocked"].includes(this.status())) {
      this.sending = false;
      this.failed = !box ? null : box === "editor" || box === "covered" ? "Close what's open in" : FAILED;
      return cx.notify();
    }
    // The session is on screen, so this goes as a key typed there would. `hc keys` waits for quiet first.
    let pressed = true;
    try {
      run("terminal.send_key", { keys: "enter", terminal: this.to.address });
    } catch {
      pressed = (await hc(["keys", this.to.address, "enter"])).code === 0;
    }
    this.sending = false;
    if (pressed) return this.sent();
    this.failed = FAILED;
    cx.notify();
  }

  render(t) {
    const { box, rim } = lookOf(t),
      name = called(this.to.name, this.to.address),
      who = [{ name, app: programAt(this.to.address) }];
    return h_flex()
      .id("send-bar")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // Or a press anywhere on it would drag it.
      .map(tipRoom(t, "send-bar", FLOAT_PAD))
      .py(FLOAT_PAD)
      .pl(14)
      .pr(FLOAT_PAD)
      .gap(12)
      .items_center()
      .rounded(box)
      .border_1()
      .border_color(rim)
      .bg(t.popover)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .map(textStyle.label)
      .text_color(t.muted)
      .child(
        h_flex()
          .gap(4)
          .child(this.failed ?? typed(this.said))
          .child(
            h_flex()
              .id("send-recipient")
              .max_w(NAME_MAX)
              .text_color(t.foreground)
              .map(tipOn(t, "send-recipient", name, { cut: TEXT, px: namedPx(name, who) }))
              .children(named(t, name, who)),
          )
          .when(Boolean(this.copied), (e) => e.child(COPIED)),
      )
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            solidButton(
              "send-now",
              this.sending ? "Sending…" : "Send",
              t,
              (cx) => cx.spawn((cx) => this.send(cx)),
              this.sending ? BUSY : false,
            ),
          )
          .child(div().text_color(t.dim).child("Enter")),
      )
      .child(
        iconButton(
          "send-close",
          "mods/tc-docs/x.svg",
          true,
          t,
          (cx) => {
            cx.stop_propagation();
            this.close();
          },
          "Leave it typed",
        ),
      );
  }
}
