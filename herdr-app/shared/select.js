// Words in a hover card that can be selected and copied, and the button that copies the ones worth it at a press. A card stays while
// the pointer is on it. tipOn uses these same cards for structured previews. Plain hints have no copy button.

import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { shortButton } from "./buttons.js";
import { ICON } from "./look.js";
import { literal } from "./markdown.js";
import { Motion, checkOver } from "./motion.js";
import { chooses, hearsPlainly, pretty } from "./pretty.js";
import { tipOn } from "./tip.js";

// Herdr selects only what it draws as Markdown, so that's what these are, with every mark in them left as it is. It draws
// that in the page's own color, whatever is set around it, so another one is given here.
// `stays` is for words on a page, not in a card.
export const selectable = (id, words, color = null, stays = false) =>
  TextView.markdown(id, literal(pretty(words)))
    .selectable(true)
    .on_selection_change(hearsPlainly(chooses(id, stays), words, pretty(words), literal(pretty(words))))
    .when(Boolean(color), (el) => el.text_color(color));

// Copies `words`, which can be a function, and shows a check for a moment, right where it was pressed.
const SHOWS_MS = 1500,
  SIDE = 22;
export const COPY_PX = SIDE; // How wide Copy is.
const mark = (t, id, label, done, insidePreview) =>
  shortButton(t, id, SIDE, done ? { color: t.finished, over: t.finished } : { color: t.dim })
    .accessibility_label(label)
    .map(insidePreview ? (el) => el.tooltip(label) : tipOn(t, id, label));
export function copyMark(t, id, words, insidePreview = false) {
  const { motion } = t;
  if (!(motion instanceof Motion)) return [];
  const done = motion.copied === id;
  return [
    mark(t, id, done ? "Copied" : "Copy", done, insidePreview)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        cx.write_to_clipboard(typeof words === "function" ? words() : words);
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
      .child(checkOver(t, id, "mods/tc-docs/copy.svg", done, undefined, ICON))
      .my(-2),
  ];
}
