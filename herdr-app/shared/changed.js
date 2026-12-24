// The dot on a part that changed because you asked, and the card it opens: what you asked, when it went live, and a way to see it as
// it was. The sidebar reads the asks and shares which parts have one (changed-parts.js), so every panel shows the same.
// Once its card has been up and gone, the dot goes everywhere.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { setShared, shared } from "herdr";
import { textButton } from "./buttons.js";
import { changesIn } from "./changed-parts.js";
import { openPicture } from "./docs-open.js";
import { day } from "./format.js";
import { HoverCards } from "./hover-card.js";
import { WORDS_TALL } from "./look.js";

export const CHANGED = "tc.changed",
  SEEN = "tc.changed.seen";
const KEPT = 40,
  NEW = 8,
  HIT = 24,
  CARD = 280;

const seen = () => shared(SEEN) ?? [];
export const changesNow = (asks) => changesIn(asks, seen());
const changeOn = (part) => {
  const one = shared(CHANGED)?.[part];
  return one && !seen().includes(one.key) ? one : null;
};
// Which it is, for a part that's drawn again only when something it says changes.
export const changeKey = (part) => changeOn(part)?.key ?? "";

// A view with dots makes its cards once, as it starts, since Herdr lets no draw do that: `this.motion.changed = new ChangeCards()`.
export class ChangeCards extends HoverCards {
  // Each step a card takes is told, so this is where one that was up is found to have gone.
  tell(cx, id = this.on) {
    super.tell(cx, id);
    const up = this.warm ? this.on : null;
    if (this.was && this.was !== up)
      setShared(SEEN, [...seen().filter((key) => key !== this.was), this.was].slice(-KEPT));
    this.was = up;
  }
}

// The dot after a heading's words, or null. It's small, so what the pointer has to reach is a row's height around it, in room the
// heading has anyway. The margin is on what hears the pointer, or only the dot itself would. `still` is its look alone, for a heading's copy.
export function changedDot(t, part, still = false) {
  const one = changeOn(part);
  const cards = t.motion?.changed;
  if (!one || !cards) return null;
  if (still) return div().size(NEW).flex_none().rounded_full().bg(t.unread);
  const dot = h_flex()
    .id(`changed-${part}`)
    .size(HIT)
    .flex_none()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(`Changed: ${one.title}`)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      cards.now(one.key, cx);
    })
    .child(div().size(NEW).rounded_full().bg(t.unread));
  return cards
    .card(
      one.key,
      t,
      dot,
      () =>
        v_flex()
          .gap(2)
          .child(div().text_color(t.muted).child("You asked"))
          .child(div().font_medium().child(one.title))
          .child(
            h_flex()
              .mt(6)
              .min_h(24)
              .gap(12)
              .items_center()
              .justify_between()
              .child(
                div()
                  .line_height(WORDS_TALL)
                  .text_color(t.muted)
                  .child(`Live since ${day(one.at, { time: true, within: true })}`),
              )
              .when(Boolean(one.picture), (e) =>
                e.child(
                  textButton(`before-${part}`, "See before", t, (cx) => {
                    cards.hide(cx);
                    openPicture(one.picture);
                  }),
                ),
              ),
          ),
      { width: CARD },
    )
    .mx((NEW - HIT) / 2);
}

// The switch for showing what changed in a doc, wherever there is one: a square in the color of what's tinted, filled while it is.
export const switchTip = (shows) => (shows ? "Hide what changed" : "Show what changed");
export const switchMark = (t, shows) =>
  div()
    .size(10)
    .rounded(3)
    .flex_none()
    .border_1()
    .border_color(t.unread)
    .when(shows, (e) => e.bg(t.unread));
