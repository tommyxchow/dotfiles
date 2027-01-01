// One notice whole, in a card under the row of tabs, for when the row has no room to say it (mods/tc-tabs/strip-notice.js). It covers no tab
// and never takes the keyboard. After a while it goes back into its mark in the row, which stays, and a press on that opens it again.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, run, window } from "herdr";
import { iconButton, textButton } from "./shared/buttons.js";
import { onCard } from "./shared/edges.js";
import { ICON, TEXT, WORDS_TALL, lookOf, raised, textStyle } from "./shared/look.js";
import { FAILED, NO_FILL, lights, pop } from "./shared/motion.js";
import {
  CARD_SHADE,
  NOTICES,
  cardIsLit,
  cardSeen,
  cardIsUp,
  COMMENT_TIP,
  closeCard,
  commentOn,
  dropNotice,
  flare,
  isFailure,
  markOf,
  notices,
  saysOf,
  stays,
} from "./shared/notices.js";
import { wake } from "./shared/tell.js";
import { pretty } from "./shared/pretty.js";

export const LOOKS_MS = 100;
const LASTS = 8000,
  PAD = 12,
  MOST = 480, // Letters of what it says, about ten lines: a program's whole output is no notice.
  LINES = 10;
const short = (body) => {
  const kept = body.split("\n").slice(0, LINES).join("\n").slice(0, MOST).trimEnd();
  return kept.length < body.trimEnd().length ? `${kept}…` : kept;
};

export class NoticeCard {
  constructor(motion, id, overlay) {
    this.motion = motion;
    this.id = id;
    this.overlay = overlay;
    this.left = LASTS;
    this.up = this.lit = this.seen = this.copied = this.gone = false;
  }
  get one() {
    return notices().find(({ id }) => id === this.id);
  }
  // Its time stands still under the pointer and behind another app, as the row's does. It goes with what it's about, and for newer news.
  look(cx) {
    if (!cardIsUp(this.id)) return this.leave(); // Put away, or left over from before our panels started over.
    if (!this.up) {
      this.up = true;
      this.lit = cardIsLit();
      return cx.notify();
    }
    if (window()?.active !== false) {
      if (!this.seen) {
        this.seen = true;
        cardSeen();
        cx.notify();
      }
      if (!this.motion.has("notice")) this.left -= LOOKS_MS;
    }
    if (this.left <= 0 || notices().at(-1) !== this.one) closeCard();
  }
  leave() {
    if (this.gone) return;
    this.gone = true;
    try {
      closeOverlay(this.overlay);
    } catch {} // It's on its way out.
  }
  away() {
    dropNotice(this.id);
    closeCard();
    wake(NOTICES);
  }

  draw(t) {
    const { one } = this;
    if (!one) return div();
    const { title, body, command } = saysOf(one),
      [mark, color] = markOf(one),
      { box } = lookOf(t),
      { top, right, bottom, left } = CARD_SHADE;
    const card = pop(
      h_flex()
        .id(`notice-${one.id}`)
        .role("status")
        .w_full()
        .items_start()
        .gap(8)
        .pl(PAD)
        .pr(6)
        .py(6)
        .rounded(box)
        .border_1()
        .border_color(lookOf(t).rim)
        .bg(t.popover)
        .map(raised.tip) // It stays up while you work, so it covers little beside itself: a shadow that fits `CARD_SHADE`.
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .text_color(t.foreground)
        // A press on one of these drags it otherwise.
        .on_mouse_down("left", (_e, cx) => {
          cx.stop_propagation();
          onCard();
        })
        .when(stays(one) && this.lit, (el) => el.child(flare(t, one, this.seen, box)))
        .map(lights(t, "notice", { color: one.action?.name ? t.hover : NO_FILL, radius: box }))
        .when(Boolean(one.action?.name), (el) =>
          el.cursor_pointer().on_click(() => {
            this.away();
            run(one.action.name, one.action.args ?? {});
          }),
        ),
      this.up,
      { top: -6 },
      FAILED,
    )
      .child(
        div()
          .py(7)
          .flex_none()
          .child(svg(mark).size(ICON).text_color(color(t))),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .py(5)
          .gap(2)
          .child(div().map(textStyle.label).child(pretty(title)))
          .when(Boolean(body), (el) =>
            el.child(
              div()
                .text_color(t.muted)
                .child(pretty(short(body))),
            ),
          )
          .when(Boolean(command), (el) =>
            el.child(
              h_flex()
                .pt(6)
                .child(
                  textButton("notice-copy", this.copied ? "Copied" : "Copy command", t, (cx) => {
                    cx.write_to_clipboard(command);
                    this.copied = true;
                  }),
                ),
            ),
          ),
      )
      .when(isFailure(one), (el) =>
        el.child(
          iconButton(
            "notice-comment",
            "mods/tc-docs/message-area.svg",
            true,
            t,
            (cx) => {
              cx.stop_propagation();
              commentOn(one);
            },
            COMMENT_TIP,
          ),
        ),
      )
      .child(
        iconButton(
          "notice-close",
          "mods/tc-docs/x.svg",
          true,
          t,
          (cx) => {
            cx.stop_propagation();
            this.away();
          },
          "Close",
        ),
      );
    return div().w_full().pt(top).pr(right).pb(bottom).pl(left).child(card);
  }
}
