// A notice in the empty stretch of the row of tabs, on one line: how it went, what happened, then what to do about it. It takes no room of
// its own and covers nothing, so nothing moves for it but the words of Files and Changes, where the row is full.
// - One that says something failed stays until you close it, and so does one that asks for a sign-in. Any other goes by itself, and not
//   while the pointer is on it or another app is in front.
// - A failure slides in with a light in its own color, once. The light waits for the window to be in front, so one that comes while you're
//   elsewhere still draws your eye. Then nothing on it moves.
// - Where a failure's words would be cut, they open in a card under the row (mods/tc-notice/card.js) as it comes, and with a press on it here
//   after that. Over the tabs, they'd cover one.
// - A press runs its action, like opening what it's about, and puts it away.

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, window } from "herdr";
import { iconButton, textButton } from "./shared/buttons.js";
import { textPx } from "./shared/lines.js";
import { ICON, ROW, TEXT, lookOf } from "./shared/look.js";
import { FAILED, GONE_MS, NO_FILL, lights, pop } from "./shared/motion.js";
import {
  cardIsUp,
  closeCard,
  dropNotice,
  flare,
  isLit,
  lightUp,
  markOf,
  notices,
  openCard,
  saysOf,
  stays,
} from "./shared/notices.js";
import { tipOn, tipRoom } from "./shared/tip.js";

const lasts = ({ level, timeout }) => timeout ?? (level === "warning" ? 8000 : 5000);

export const LOOKS_MS = 100;
const MOST = 720,
  GAP = 8,
  PAD = 9;
// With less room than this a notice says too little, so the words of Files and Changes give way to it, and with less than the second it's only
// its mark. A press on that opens its card, which has the ×, since a failure put away unread is lost.
export const NOTICE_PX = 260;
const WORDS_PX = 110,
  BODY_PX = 130; // The least of what comes after its title that says anything.

export class StripNotice {
  constructor(motion) {
    this.motion = motion;
    // The one that has come in, by its id: after an install, the one that was here before it.
    this.up = isLit(this.one?.id) ? this.one.id : null;
    this.left = new Map(); // How much longer each stays, by its id.
    this.closing = new Map(); // Until when each one on its way out is drawn, by its id.
    this.drawn = null; // The one last drawn, by its id.
    this.copied = null;
    this.at = null; // Where a card under it goes, once the row has said (`place`).
    this.takes = 0; // How wide the last one drawn is at most.
    this.isCut = false; // Whether the row had no room for what the last one drawn is about.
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
      for (const part of ["notice", "notice-close", "notice-copy"]) this.motion.over.delete(part); // Herdr doesn't say the pointer left what goes away under it.
      cx.notify();
    } else if (this.up !== one.id) {
      if (this.drawn !== one.id) return cx.notify(); // Drawn once where it comes from, or it would just be there.
      this.up = one.id;
      if (stays(one) && this.isCut && !isLit(one.id)) openCard(one, this.at, true);
      cx.notify();
    } else if (stays(one)) {
      if (isLit(one.id) || window()?.active === false) return;
      lightUp(one.id);
      cx.notify();
    } else if (!this.motion.has("notice") && !cardIsUp(one.id) && window()?.active !== false) {
      const left = (this.left.get(one.id) ?? lasts(one)) - LOOKS_MS;
      this.left.set(one.id, left);
      if (left <= 0) this.close(one, cx);
    }
  }
  close(one, cx) {
    this.closing.set(one.id, Date.now() + GONE_MS);
    if (this.up === one.id) this.up = null;
    if (cardIsUp(one.id)) closeCard();
    cx.notify();
  }

  // In `room` px, or null with nothing to say. `at` is where a card under it goes.
  draw(t, room, at = { end: 0, top: 0 }) {
    const { one } = this;
    this.at = at;
    this.drawn = one?.id ?? null;
    if (!one) return null;
    const { title, command, ...said } = saysOf(one),
      body = said.body.replace(/\s+/g, " "),
      more = notices().length - 1,
      small = room < WORDS_PX;
    const [mark, color] = markOf(one),
      shut = cardIsUp(one.id),
      wide = textPx(title, TEXT) + (body ? GAP + textPx(body, TEXT) : 0),
      around = 2 + 2 * PAD + ICON + GAP + ROW + (command ? 130 : 0) + (more ? 34 : 0),
      cut = small || wide + around > Math.min(room, MOST),
      whole = !small && textPx(title, TEXT) + around <= Math.min(room, MOST),
      says = body && (!cut || Math.min(room, MOST) - around - GAP - textPx(title, TEXT) >= BODY_PX);
    this.isCut = !whole;
    this.takes = small ? ROW : Math.min(room, MOST, wide + around);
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
        // A thin edge in its color, which no tab has, tells it from one more tab in a full row.
        .when(stays(one), (el) => el.border_1().border_color(`${color(t)}80`))
        .text_size(TEXT)
        .text_color(t.foreground)
        // On the bare row a press would start to move the window.
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .when(stays(one), (el) => el.child(flare(t, one, isLit(one.id), lookOf(t).corner)))
        // It hears the pointer either way, since its time stands still under it.
        .map(lights(t, "notice", { color: one.action?.name || !whole ? t.hover : NO_FILL }))
        .when(Boolean(one.action?.name) || !whole, (el) => el.cursor_pointer())
        .on_click((_e, cx) => {
          if (!whole) {
            if (cardIsUp(one.id)) closeCard(); // Asked now, since a card that goes by itself doesn't draw the row.
            else openCard(one, at);
            return cx.notify();
          }
          if (!one.action?.name) return;
          close(cx);
          run(one.action.name, one.action.args ?? {});
        }),
      this.up === one.id,
      stays(one) ? { left: 14 } : { top: -6 },
      stays(one) ? FAILED : undefined,
    )
      .map(tipOn(t, "notice", cut && !shut && { title, under: command || body }))
      .child(one.icon ? image(one.icon).size(ICON).flex_none() : svg(mark).size(ICON).flex_none().text_color(color(t)))
      .when(!small, (el) =>
        el
          .child(div().flex_initial().min_w(0).truncate().child(title))
          .when(Boolean(says), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(body)))
          .when(more > 0, (el) => el.child(div().flex_none().text_color(t.dim).child(`+${more}`)))
          // In a tight row its card has the button.
          .when(Boolean(command) && whole, (el) =>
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
