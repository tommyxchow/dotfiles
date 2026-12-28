// A choice's letter in front of the choice, where you can pick it: in a small filled square that goes solid once it's your
// pick, so it reads as the choice's name and not as a word. What was decided a while ago, in the Inbox's Decided and in
// Activity, has the plain capital, since a check says which won there. decision.js has how the letter itself shows.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { centered } from "./centered.js";
import { shownLetter } from "./decision.js";
import { lookOf, typeSize, textStyle } from "./look.js";
import { NO_FILL, PICK, lights } from "./motion.js";

// The square beside words of 16 and of 13: its size, its letter's, and its corner. A capital is half as tall as its square in
// both, so there's as much over it as under it.
export const LETTER = { box: 20, text: typeSize.choice, corner: 6 },
  SMALL_LETTER = { box: 16, text: typeSize.smallChoice, corner: 5 };
// `on` for the one picked. Its solid square fades in under the letter, since Herdr can't fade a color.
export const letterBox = (t, id, letter, on, { box, text, corner } = LETTER) =>
  h_flex()
    .relative()
    .size(box)
    .flex_none()
    .rounded(corner)
    .bg(lookOf(t).key)
    .child(
      div()
        .id(`${id}-solid`)
        .absolute()
        .inset_0()
        .rounded(corner)
        .bg(t.foreground)
        .opacity(on ? 1 : 0)
        .transition("opacity", PICK),
    )
    .child(
      centered(shownLetter(letter), box, text)
        .map(textStyle.emphasis)
        .text_color(on ? t.background : t.foreground),
    );
// In a line as tall as `high`, level with its words.
export const letterAt = (high, el) => h_flex().h(high).flex_none().items_center().child(el);

// The edge and selection are overlays: picking never changes the room the words have.
// The Inbox already has a card around the whole question, so it has only the picked edge.
export function optionRow(
  /** @type {Drawn} */ t,
  id,
  { on, open, bare = false, face = lookOf(t).card, fill = lookOf(t).over, part = null },
) {
  const { box, corner, line } = lookOf(t),
    radius = bare ? corner : box;
  const row = h_flex()
    .id(id)
    .relative()
    .rounded(radius)
    .items_start()
    .when(!bare, (el) => el.bg(face))
    .when(open, (el) => el.cursor_pointer().map(lights(t, id, { radius, color: on ? NO_FILL : fill, press: t.hover })))
    .when(!bare, (el) =>
      el.child(
        div()
          .absolute()
          .inset_0()
          .rounded(radius)
          .border_1()
          .border_color(on ? NO_FILL : line),
      ),
    );
  return (part ? part.box(row.w_full()) : row).child(
    div()
      .id(`${id}-picked`)
      .absolute()
      .inset_0()
      .rounded(radius)
      .border_1()
      .border_color(`${t.foreground}90`)
      .bg(fill)
      .opacity(on ? 1 : 0)
      .transition("opacity", PICK),
  );
}
