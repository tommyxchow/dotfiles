// What a comment is wherever you can write one, on lines of a diff (Changes) or a part of a doc (Docs): how it reads in the
// message that goes to a session, and the box it's written in. The card one waits in on a diff is here too, and Docs draws its own.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { TEXT, lookOf } from "./look.js";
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
export const commentId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// The card a comment on a diff waits in. One on a doc has no line, so it isn't taken for a choice to press (comments.js in tc-docs).
export function commentCard(t) {
  const { box, card, line } = lookOf(t);
  return v_flex().px(10).pt(4).pb(8).rounded(box).border_1().border_color(line).bg(card).text_size(TEXT);
}

// Makes `el` the box a comment is written in: a text box sunk into the page like every other, with its buttons
// inside. `focused` is while it has the keyboard, and `ring` the soft one it has then, outside its line. `round` is its
// corners, and without `sunk` it's the page's own color.
export function commentBox(el, t, focused, ring = true, round = lookOf(t).box, sunk = true) {
  const { field, fieldLine } = lookOf(t);
  return el.rounded(round).border_1().border_color(focused ? t.accent : field === NO_FILL ? t.border : fieldLine).bg(t.background).when(sunk && field !== NO_FILL, (e) => e.child(div().absolute().inset_0().rounded(round - 1).bg(field)))
    .when(ring && focused, (e) => e.child(div().absolute().top(-4).bottom(-4).left(-4).right(-4).rounded(round + 3).border(3).border_color(`${t.accent}38`)));
}
