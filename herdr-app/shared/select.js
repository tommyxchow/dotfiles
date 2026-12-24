// Words in a hover card that can be selected and copied, and the buttons that copy the ones worth it at a press or put them in a session's box. A card stays
// while the pointer is on it, so there's time for that. A tooltip goes as the pointer leaves for it, so what it says is
// copied from the right-click menu of what it's on (`offersCopy` in open-menu.js).

import { div, svg } from "gpui-kit";
import { TextView } from "gpui-base";
import { ICON, lookOf } from "./look.js";
import { literal } from "./markdown.js";
import { Motion, checkOver, lit } from "./motion.js";
import { typeInto } from "./type-into.js";

// Herdr selects only what it draws as Markdown, so that's what these are, with every mark in them left as it is. It draws
// that in the page's own color, whatever is set around it, so another one is given here.
export const selectable = (id, words, color = null) =>
  TextView.markdown(id, literal(words))
    .selectable(true)
    .when(Boolean(color), (el) => el.text_color(color));

// Copies `words`, and shows a check for a moment, right where it was pressed. It has no tooltip: the icon says it, and one can't
// open over a card.
const SHOWS_MS = 1500,
  SIDE = 22;
const mark = (t, id, label, done = false) =>
  lit(t, id, div(), { radius: lookOf(t).corner - 3 })
    .size(SIDE)
    .my(-2)
    .flex_none()
    .flex()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(label)
    .text_color(done ? t.finished : t.dim)
    .hover((s) => s.text_color(done ? t.finished : t.foreground));
export function copyMark(t, id, words) {
  const { motion } = t;
  if (!(motion instanceof Motion)) return [];
  const done = motion.copied === id;
  return [
    mark(t, id, done ? "Copied" : "Copy", done)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        cx.write_to_clipboard(words);
        motion.copied = id;
        cx.notify();
        const press = (motion.copying = {});
        cx.timer.after(SHOWS_MS, (cx) => {
          if (motion.copying === press) {
            motion.copied = null;
            cx.notify();
          }
        });
      })
      .child(checkOver(t, id, "mods/tc-docs/copy.svg", done, undefined, ICON)),
  ];
}

// Puts `words` in the box of the session `to`, { address, name }, with the pointer after them, to add your own before you send.
// It looks as a reply does in a chat app, which is what it is.
export const replyMark = (t, id, words, to) =>
  mark(t, id, `Reply to ${to.name}`)
    .child(svg("mods/tc-docs/reply.svg").size(ICON))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      cx.spawn((cx) => typeInto(to, startOf(words), null, cx));
    });
// What you add starts on a line of its own.
export const startOf = (words) => `${words}\n\n`;
