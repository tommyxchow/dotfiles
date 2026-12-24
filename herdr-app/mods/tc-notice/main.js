// Modified by tc from Herdr's toast (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo).
// The notices in the corner, Herdr's own and any mod's notify(). Herdr places each one, frames it and takes it away. Changes here:
// - It's in the look our mods share (shared/look.js), and says how it went with the marks our lists use, so a color never says it alone.
// - One about an agent has the mark its row has and says what the agent said. Herdr's says its space and tab, and gives a question
//   the look of an error, and so one that stopped at its usage limit, which waits.
// - A command to run is in the terminal's font.
// - One that needs you goes once its session has moved on, as after you answered it. Herdr's stays its whole time, asking what's answered.
// - A × puts it away. A press anywhere else runs its action, like going to the agent, and Herdr's has no way to only close one.

import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, panes, props, run, terminals, theme } from "herdr";
import { appIcon } from "./shared/app-icon.js";
import { iconButton, textButton } from "./shared/buttons.js";
import { codeWords } from "./shared/code-font.js";
import { textPx, wordLines } from "./shared/lines.js";
import { ICON, TEXT, dress } from "./shared/look.js";
import { Motion, lights } from "./shared/motion.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { spoken } from "./shared/titles.js";
import { isLimited, waitingOn } from "./shared/waiting.js";
import { stateMark } from "./shared/work-states.js";

const MARKS = {
  error: ["mods/tc-side/triangle-alert.svg", (t) => t.error],
  warning: ["mods/tc-side/triangle-alert.svg", (t) => t.wrong],
  success: ["mods/tc-docs/check.svg", (t) => t.finished],
};
// Herdr sends an agent's question as an error and its finish as info, both with going to it as the action.
const AGENT = { error: "blocked", info: "done" };
const NEEDS_YOU = ["blocked", "error"];
// Herdr words this one for a terminal, so its command gets a button that copies it.
const LOGIN = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/;

// Herdr makes its own toast as tall as an error's words, and any other mod's 70px: a title on one line and two lines
// under it, in this much room. What doesn't fit is whole in the tooltip.
const ROOM = 254;
// Inside the corner of the frame Herdr draws, or the fill shows past it.
const CORNER = 6;

export default class Notice extends View {
  init() {
    this.motion = new Motion();
  }

  // What the agent said when this came, and whether that was its usage limit. It can say something else while this is up, and this is
  // still about the first.
  said(action) {
    if (!this.first) {
      const k = terminals().find((one) => one.address === action.args?.terminal),
        limited = isLimited(k),
        says = limited ? waitingOn(k) : (k?.report?.msg ?? k?.report);
      this.first = {
        limited,
        status: NEEDS_YOU.includes(k?.status) ? k.status : null,
        words: typeof says === "string" ? spoken(says) : "",
      };
    }
    return this.first;
  }

  // It asked, and its session has moved on. One you have the pointer on stays, since you're reading it or about to press it.
  isOver(action) {
    const { status } = this.said(action);
    return (
      status &&
      terminals().find((one) => one.address === action.args?.terminal)?.status !== status &&
      !this.motion.has("notice")
    );
  }

  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const t = dress(this.motion.on(theme(), cx)),
      { level, icon, action, overlay, ...said } = props() ?? {},
      title = said.title ?? "",
      told = said.body ?? "";
    const about = action?.name === "agent.focus" ? AGENT[level] : null,
      state = about && this.said(action).limited ? "waiting" : about,
      body = (state && this.said(action).words) || told,
      app = state && appIcon(panes().find((one) => one.terminal === action.args?.terminal)?.program, ICON, t);
    const login = LOGIN.exec(body)?.[1],
      command = login && `hc machine login ${login}`,
      close = () => closeOverlay(overlay);
    if (about === "blocked" && this.isOver(action)) cx.timer.after(0, close);
    const [mark, color] = MARKS[level] ?? [],
      lines = wordLines(body.replace(/\s+/g, " "), TEXT, ROOM, 2),
      cut = !login && (textPx(title, TEXT) > ROOM - (app ? ICON + 6 : 0) || lines.at(-1)?.endsWith("…"));
    return v_flex()
      .id("notice")
      .map(tipRoom(t, "notice", 8))
      .role("status")
      .size_full()
      .px(14)
      .justify_center()
      .rounded(CORNER)
      .bg(t.popover)
      .text_size(TEXT)
      .line_height("18px")
      .text_color(t.foreground)
      .when(Boolean(action?.name), (el) => el.cursor_pointer().map(lights(t, "notice", { radius: CORNER })))
      .on_click(() => {
        close();
        if (action?.name) run(action.name, action.args ?? {});
      })
      .map(tipOn(t, "notice", cut && { title: title || body, under: title && body }))
      .child(
        h_flex()
          .gap(10)
          .items_start()
          .child(
            h_flex()
              .h(18)
              .w(ICON)
              .flex_none()
              .items_center()
              .justify_center()
              .child(
                state
                  ? stateMark(t, state)
                  : icon
                    ? image(icon).size(ICON)
                    : mark
                      ? svg(mark).size(ICON).text_color(color(t))
                      : div().size(8).rounded_full().bg(t.unread),
              ),
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .child(
                h_flex()
                  .gap(6)
                  .children(
                    [
                      app,
                      div()
                        .flex_1()
                        .min_w(0)
                        .truncate()
                        .font_semibold()
                        .child(login ? `${login} needs a login` : title),
                    ].filter(Boolean),
                  ),
              )
              .when(Boolean(body) && !login, (el) =>
                el.child(
                  v_flex()
                    .text_color(t.muted)
                    .children(lines.map((line) => div().truncate().child(line))),
                ),
              )
              .when(Boolean(login), (el) =>
                el.child(
                  h_flex()
                    .gap(8)
                    .child(div().flex_1().min_w(0).truncate().map(codeWords()).text_color(t.muted).child(command))
                    .child(
                      textButton("notice-copy", this.copied ? "Copied" : "Copy", t, (cx) => {
                        cx.write_to_clipboard(command);
                        this.copied = true;
                        cx.notify();
                      }),
                    ),
                ),
              ),
          )
          .child(
            h_flex()
              .h(18)
              .flex_none()
              .items_center()
              .mr(-6)
              .child(iconButton("notice-close", "mods/tc-docs/x.svg", true, t, close, "Close")),
          ),
      );
  }
}
