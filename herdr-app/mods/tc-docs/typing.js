// Types words into a session and leaves them there, unsent, with a small bar over it whose Send
// presses Enter. `hc send` always sends, and `hc keys` has no capitals or slashes, so the words are
// pasted: they go on the clipboard for a moment, and what was there comes back.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { closeOverlay, focused, hc, notify, openOverlay, props, run, terminals } from "herdr";
import { goToSession } from "./shared/doc-session.js";
import { isAgent } from "./shared/sessions.js";
import { iconButton, solidButton } from "./shared/buttons.js";
import { tipRoom } from "./shared/tip.js";
import { textPx } from "./shared/lines.js";
import { iconPx, named, programAt } from "./shared/session-line.js";
import { called } from "./shared/hq.js";
import { FLOAT_PAD, TEXT, WORDS_TALL, lookOf } from "./shared/look.js";

// A session in another tab or space is on screen within a few frames; past two seconds it isn't coming.
const LOOK_MS = 50,
  SHOWN_MS = 2000;
// Herdr reads the clipboard as it pastes, a moment after it's asked.
const PASTED_MS = 400;
// The agent there, or null once it has closed or left a plain shell behind.
const find = (address) => terminals().find((k) => k.address === address && isAgent(k)) ?? null;
// Whether what's typed goes to it: a pane can show another terminal in place of its own for a while.
const there = (address) => {
  const at = focused();
  return (at?.shown ?? at?.terminal) === address;
};

// Room for a word or two, or a short command, in the bar. It leaves out anything longer.
const SHORT = 24;
const quoted = (words) => (words.length <= SHORT && !words.includes("\n") ? `“${words}”` : null);

let typing = false; // One at a time, or a second click would type the words again.
export async function typeInto(to, words, doc, cx, press = null) {
  if (typing) return false;
  typing = true;
  try {
    return await type(to, words, doc, cx, press);
  } finally {
    typing = false;
  }
}
async function type(to, words, doc, cx, press) {
  // Keys pressed at a permission prompt would answer it, and one can come up during the wait.
  const prompted = () => find(to.address)?.status === "blocked";
  goToSession(to.address);
  for (let waited = 0; !prompted() && !there(to.address) && waited < SHOWN_MS; waited += LOOK_MS)
    await cx.sleep(LOOK_MS);
  const blocked = prompted();
  if (blocked || !find(to.address) || !there(to.address)) {
    cx.write_to_clipboard(words);
    notify({
      title: blocked
        ? `${called(to.name, to.address)} is waiting on a prompt`
        : `Couldn't type into ${called(to.name, to.address)}`,
      body: blocked
        ? "Answer it first. The words are copied, so you can paste them after."
        : "The words are copied, so you can paste them there.",
      level: "warning",
    });
    return false;
  }
  const kept = cx.read_from_clipboard();
  cx.write_to_clipboard(words);
  run("terminal.paste");
  const bar = { part: "send", to, doc, said: quoted(words), copied: kept === undefined };
  // One bar at a time. With no press it's in the middle, and once dragged it stays put.
  openOverlay({
    kind: "window",
    key: "tc-docs-send",
    frame: "none",
    ...(press && { at: under(press, bar) }),
    mod: "tc-docs",
    props: bar,
  });
  await cx.sleep(PASTED_MS);
  // An image can't be put back, so the bar says the words are what's copied now.
  if (kept !== undefined && cx.read_from_clipboard() === words) cx.write_to_clipboard(kept);
  return true;
}

const typed = (said) => `Typed ${said ? `${said} ` : ""}into`,
  COPIED = "and still copied",
  NAME_MAX = 240;
// Just under the press that asked for it, with Send a step to its left: Herdr's own "pointer" is gone by
// now. Herdr keeps a window in at the bottom but not at the right, so it ends by the page's right edge.
const BUTTONS = 190; // All of the bar but its words.
function under(press, { to, said, copied }) {
  const width =
    textPx(typed(said), TEXT) +
    Math.min(NAME_MAX, textPx(called(to.name, to.address), TEXT)) +
    iconPx(programAt(to.address)) +
    (copied ? textPx(COPIED, TEXT) : 0) +
    BUTTONS;
  return { x: Math.max(8, Math.min(press.x - 260, press.right - 8 - width)), y: press.y + 12 };
}

// The bar, with the room around its buttons that every bar that floats has. It goes once the words are sent or the session is left. Only its own Send marks the doc done:
// a session can start working for many reasons, so after Enter there its next verdict says so.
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
      if (started || !status || status === "blocked" || focused()?.tab !== this.tab) this.close();
    });
  }
  status() {
    const k = find(this.to.address);
    return k && (k.status ?? "idle");
  }
  close() {
    this.gone = true;
    closeOverlay(props().overlay);
  }
  // The doc has been answered; its session changes the verdict when it gets to it. `doc` is { path,
  // hash } as it was typed, so a doc saved since, which may ask something new, isn't marked done.
  sent() {
    try {
      if (this.doc) run(`tc-docs.step-sent=${JSON.stringify(this.doc)}`);
    } finally {
      this.close();
    }
  }

  async send(cx) {
    // A double click on the button that opened this isn't a yes to sending.
    if (this.gone || this.sending || [null, "blocked"].includes(this.status()) || Date.now() - this.opened < 500)
      return;
    this.sending = true;
    cx.notify();
    // The session is on screen, so this goes as a key typed there would. `hc keys` waits for quiet first.
    let pressed = true;
    try {
      run("terminal.send_key", { keys: "enter", terminal: this.to.address });
    } catch {
      pressed = (await hc(["keys", this.to.address, "enter"])).code === 0;
    }
    this.sending = false;
    if (pressed) return this.sent();
    this.failed = true;
    cx.notify();
  }

  render(t) {
    const { box, line } = lookOf(t),
      hold = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    return h_flex()
      .id("send-bar")
      .map(tipRoom(t, "send-bar", FLOAT_PAD))
      .py(FLOAT_PAD)
      .pl(14)
      .pr(FLOAT_PAD)
      .gap(12)
      .items_center()
      .rounded(box)
      .border_1()
      .border_color(line)
      .bg(t.popover)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .font_medium()
      .text_color(t.muted)
      .child(
        h_flex()
          .gap(4)
          .child(this.failed ? "Couldn't press Enter in" : typed(this.said))
          .child(
            h_flex()
              .max_w(NAME_MAX)
              .text_color(t.foreground)
              .children(
                named(t, called(this.to.name, this.to.address), [
                  { name: called(this.to.name, this.to.address), app: programAt(this.to.address) },
                ]),
              ),
          )
          .when(Boolean(this.copied), (e) => e.child(COPIED)),
      )
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(
            hold(
              solidButton("send-now", this.sending ? "Sending…" : "Send", t, (cx) => cx.spawn((cx) => this.send(cx))),
            ),
          )
          .child(div().text_color(t.dim).child("Enter")),
      )
      .child(
        hold(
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
        ),
      );
  }
}
