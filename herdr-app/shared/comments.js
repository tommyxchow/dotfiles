// What a comment is wherever you can write one, on lines of a diff (Changes) or a part of a doc (Docs): how it reads in the
// message that goes to a session, the strip it waits in, and the box it's written in.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { ICON, UI_FONT, lookOf, nested } from "./look.js";
import { NO_FILL } from "./motion.js";

const QUOTE_LINES = 12;
// One comment in a message: `head` says what it's on, then those lines quoted, then its words.
export function commentItem(head, quote, words) {
  const shown = quote.slice(0, QUOTE_LINES).map((line) => `   > ${line}`);
  if (quote.length > QUOTE_LINES) shown.push(`   > … ${quote.length - QUOTE_LINES} more lines`);
  // Each line of a comment keeps the item's indent, so a second paragraph still reads as part of it.
  return [head, ...shown, ...words.split(/\r?\n/).map((line) => (line ? `   ${line}` : ""))].join("\n");
}

export const removedWords = (text) => `Removed “${text.replace(/\s*\n\s*/g, " ")}”`;
export const settledWords = (text) => `Settled “${text.replace(/\s*\n\s*/g, " ")}”`;
export const commentId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const WORDS = 14,
  LINE = 22; // Its text and how tall a line of it is.
export const PAD = 9,
  SIDE = 14,
  BETWEEN = 12; // Around its words, and from its bubble to them: a question's letter and words are in the same two columns.
export const WORDS_AT = SIDE + ICON + BETWEEN; // From its left edge to its words.
export const TUCK = 6; // From the box's buttons to its edge.
export const MARK_IN = 8; // From a comment's own two, Edit and remove, to its edge.
// A comment and its box hold buttons, so they have the corners of what holds them (look.js), and the buttons ones that run level inside those.
export const tuckCorner = (t) => nested(lookOf(t).box, TUCK),
  markCorner = (t) => nested(lookOf(t).box, MARK_IN);
export const BUBBLE = "mods/tc-docs/message-square.svg",
  FILLED = "mods/tc-docs/message-square-fill.svg",
  PENCIL = "mods/tc-changes/pencil.svg",
  CLOSE = "mods/tc-docs/x.svg";

// What a comment, its box and a removed one share, so its words stay where they are from one to the next: its bubble at the left, then
// its words. `line` is the one around it, which is inside its size. It's in Herdr's own font, since a doc in the serif is
// someone else's words, and so is a diff's code.
export function commentRow(el, icon, color, line = 0) {
  return el
    .px(SIDE - line)
    .py(PAD - line)
    .gap(BETWEEN)
    .items_start()
    .font_family(UI_FONT)
    .text_size(WORDS)
    .line_height(`${LINE}px`)
    .child(h_flex().h(LINE).flex_none().items_center().child(svg(icon).size(ICON).text_color(color)));
}

// Makes `el` the box a comment is written in: a text box sunk into the page like every other, with its buttons
// inside. `focused` is while it has the keyboard, and `ring` the soft one it has then, outside its line. `round` is its
// corners, and without `sunk` it's all `surface`, the page's own color unless it floats over something.
/** @param {Theme} t */
export function commentBox(el, t, focused, ring = true, round = lookOf(t).box, sunk = true, surface = t.background) {
  const { field, fieldLine } = lookOf(t);
  return el
    .rounded(round)
    .border_1()
    .border_color(focused ? t.focus : field === NO_FILL ? t.border : fieldLine)
    .bg(surface)
    .when(sunk && field !== NO_FILL, (e) =>
      e.child(
        div()
          .absolute()
          .inset_0()
          .rounded(round - 1)
          .bg(field),
      ),
    )
    .when(ring && focused, (e) =>
      e.child(
        div()
          .absolute()
          .top(-4)
          .bottom(-4)
          .left(-4)
          .right(-4)
          .rounded(round + 3)
          .border(3)
          .border_color(`${t.focus}38`),
      ),
    );
}
