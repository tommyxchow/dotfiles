// A notice in the empty stretch of the row of tabs, on one line: how it went, what happened, then what to do about it. It takes no room of
// its own and covers nothing, so nothing moves for it but the words of Files and Changes, where the row is full.
// - One that says something failed stays until you close it, and so does one that asks for a sign-in. Any other goes by itself, and not
//   while the pointer is on it or another app is in front.
// - A press runs its action, like opening what it's about, and puts it away.

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, window } from "herdr";
import { iconButton, textButton } from "./shared/buttons.js";
import { textPx } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf } from "./shared/look.js";
import { GONE_MS, NO_FILL, lights, pop } from "./shared/motion.js";
import { dropNotice, notices } from "./shared/notices.js";
import { tipOn, tipRoom } from "./shared/tip.js";

const MARKS = {
  error: ["mods/tc-side/triangle-alert.svg", (t) => t.error],
  warning: ["mods/tc-side/triangle-alert.svg", (t) => t.wrong],
  success: ["mods/tc-docs/check.svg", (t) => t.finished],
};
// Herdr words this one for a terminal, so its command gets a button that copies it.
const LOGIN = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/;
const loginOf = ({ body }) => LOGIN.exec(body)?.[1];
const stays = (one) => one.level === "error" || Boolean(loginOf(one));
const lasts = ({ level, timeout }) => timeout ?? (level === "warning" ? 8000 : 5000);

export const LOOKS_MS = 100;
const MOST = 560,
  GAP = 8,
  PAD = 9;
// With less room than this a notice says too little, so the words of Files and Changes give way to it, and with less than the second it's only
// its mark. A press on that lays the words over the tabs, with their ×, since a failure put away unread is lost.
export const NOTICE_PX = 260;
const WORDS_PX = 110,
  BODY_PX = 130; // The least of what comes after its title that says anything.

export class StripNotice {
  constructor(motion) {
    this.motion = motion;
    this.up = null; // The one that has come in, by its id.
    this.left = new Map(); // How much longer each stays, by its id.
    this.closing = new Map(); // Until when each one on its way out is drawn, by its id.
    this.drawn = null; // The one last drawn, by its id.
    this.copied = null;
    this.opened = null; // The one whose mark was pressed, by its id.
  }
  get one() {
    return notices().at(-1) ?? null;
  }

  // Every LOOKS_MS, on the row's own timer: a wait begun as another panel wakes this one is that panel's, and ends with it. What was said
  // comes in, stays its time and leaves the way it came, and then one from before it that's still to be closed is back.
  look(cx) {
    const { one } = this;
    if (!one) return;
    for (const old of notices()) if (old !== one && !stays(old)) dropNotice(old.id); // Passing news has passed once there's newer.
    if (this.closing.has(one.id)) {
      if (Date.now() < this.closing.get(one.id)) return;
      dropNotice(one.id);
      this.closing.delete(one.id);
      this.left.delete(one.id);
      this.motion.over.delete("notice"); // Herdr doesn't say the pointer left what goes away under it.
      cx.notify();
    } else if (this.up !== one.id) {
      if (this.drawn !== one.id) return cx.notify(); // Drawn once where it comes from, or it would just be there.
      this.up = one.id;
      cx.notify();
    } else if (!stays(one) && !this.motion.has("notice") && window()?.active !== false) {
      const left = (this.left.get(one.id) ?? lasts(one)) - LOOKS_MS;
      this.left.set(one.id, left);
      if (left <= 0) this.close(one, cx);
    }
  }
  close(one, cx) {
    this.closing.set(one.id, Date.now() + GONE_MS);
    if (this.up === one.id) this.up = null;
    cx.notify();
  }

  // Whether its words lie over the tabs, which is for the row to place.
  isOver(room) {
    return room < WORDS_PX && this.one?.id === this.opened;
  }
  // In `room` px, or null with nothing to say.
  draw(t, room) {
    const { one } = this;
    this.drawn = one?.id ?? null;
    if (!one) return null;
    const login = loginOf(one),
      title = login ? `${login} needs a login` : one.title || one.body,
      body = login || !one.title ? "" : one.body.replace(/\s+/g, " "),
      command = login && `hc machine login ${login}`,
      more = notices().length - 1,
      small = room < WORDS_PX;
    const [mark, color] = MARKS[one.level] ?? ["mods/tc-search/info.svg", (t) => t.muted],
      wide = textPx(title, TEXT) + (body ? GAP + textPx(body, TEXT) : 0),
      around = 2 * PAD + ICON + GAP + ROW + (login ? 130 : 0) + (more ? 34 : 0),
      cut = small || wide + around > Math.min(room, MOST),
      says = body && (!cut || Math.min(room, MOST) - around - GAP - textPx(title, TEXT) >= BODY_PX);
    // The × is in the notice, whose own press would run what it's about.
    const close = (cx) => {
      cx.stop_propagation();
      this.close(one, cx);
    };
    return pop(
      h_flex()
        .id(`notice-${one.id}`)
        .map(tipRoom(t, "notice", 6))
        .role("status")
        .h(ROW)
        .min_w(small ? ROW : 0)
        .max_w(small ? ROW : Math.min(room, MOST))
        .flex_initial()
        .items_center()
        .gap(GAP)
        .when(!small, (el) => el.pl(PAD))
        .when(small, (el) => el.w(ROW).flex_none().justify_center())
        .rounded(lookOf(t).corner)
        .bg(stays(one) ? t.selected : t.hover)
        .text_size(TEXT)
        .text_color(t.foreground)
        // Laid over the tabs, it keeps every press from the one under it.
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_mouse_down("middle", (_e, cx) => cx.stop_propagation())
        .on_mouse_down("right", (_e, cx) => cx.stop_propagation())
        // It hears the pointer either way, since its time stands still under it.
        .map(lights(t, "notice", { color: one.action?.name || small ? t.hover : NO_FILL }))
        .when(Boolean(one.action?.name) || small, (el) => el.cursor_pointer())
        .on_click((_e, cx) => {
          if (small) {
            // Opened with no room for its words, even over the tabs: they're in its tooltip, and a press puts it away.
            if (this.opened === one.id) return close(cx);
            this.opened = one.id;
            return cx.notify();
          }
          if (!one.action?.name) return;
          close(cx);
          run(one.action.name, one.action.args ?? {});
        }),
      this.up === one.id,
      { top: -6 },
    )
      .map(tipOn(t, "notice", cut && { title, under: command || body }))
      .child(one.icon ? image(one.icon).size(ICON).flex_none() : svg(mark).size(ICON).flex_none().text_color(color(t)))
      .when(!small, (el) =>
        el
          .child(div().flex_initial().min_w(0).truncate().child(title))
          .when(Boolean(says), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(body)))
          .when(more > 0, (el) => el.child(div().flex_none().text_color(t.dim).child(`+${more}`)))
          .when(Boolean(login), (el) =>
            el.child(
              textButton(
                "notice-copy",
                this.copied === one.id ? "Copied" : "Copy command",
                t,
                (cx) => {
                  cx.write_to_clipboard(command);
                  this.copied = one.id;
                },
                null,
                true,
              ),
            ),
          )
          .child(iconButton("notice-close", "mods/tc-docs/x.svg", true, t, close, "Close")),
      );
  }
}
