// What a card has of a ticket's own: its number, which opens it, and how much it matters, as one small mark. A list of work says both in its own
// words (board-source.js), and your requests have neither.
//
// To change it: LEVELS is which words mean which mark, and the marks are drawn in herdr-app/icons.mjs.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { codeBeside } from "./shared/code-font.js";
import { linkTip } from "./shared/link-says.js";
import { ICON } from "./shared/look.js";
import { lightsWords } from "./shared/motion.js";
import { isWeb, openOut, outArrow } from "./shared/outward.js";
import { tipOn } from "./shared/tip.js";

export const NUMBER = 20; // How tall its line is, as the lines of the title under it.

// By how a priority begins, as every tracker has words of its own for the same few. One that's none of them gets a flag, and still says its word.
const LEVELS = [
  { mark: "urgent", bright: true, when: /^(?:urgent|critical|blocker|highest|p0)\b/i },
  { mark: "high", bright: true, when: /^(?:high|major|p1)\b/i },
  { mark: "medium", when: /^(?:medium|normal|p2)\b/i },
  { mark: "low", when: /^(?:low|lowest|minor|trivial|p[3-9])\b/i },
];
const OTHER = { mark: "other", bright: false },
  NONE = /^(?:none|no priority|not set)$/i;
export const hasPriority = ({ priority }) => Boolean(priority) && !NONE.test(priority);
export const levelOf = (priority) => LEVELS.find(({ when }) => when.test(priority)) ?? OTHER;
// "Urgent priority", for its tooltip and for the open card.
export const prioritySaid = (priority) => (/priority/i.test(priority) ? priority : `${priority} priority`);
// The high ones are as bright as the title and the rest as quiet as the time, so a column is gone through by its bright ones. None is red, which
// is only for what needs you.
export function priorityMark(t, id, priority, isOver) {
  const { mark, bright = false } = levelOf(priority);
  return div()
    .id(`${id}-priority`)
    .size(ICON)
    .flex_none()
    .map(tipOn(t, `${id}-priority`, prioritySaid(priority)))
    .accessibility_label(prioritySaid(priority))
    .child(
      svg(`mods/tc-docs/priority-${mark}.svg`)
        .size(ICON)
        .text_color(bright && !isOver ? t.foreground : t.dim),
    );
}

// Whether its number is the way to it, so nothing else on the card has to be.
export const isWay = ({ number = null, link }) => Boolean(number) && isWeb(link);
// The first line of its card, which starts where the title does. With no page to go to it's only words.
export function numberLine(t, id, { number, link }) {
  const words = div().min_w(0).truncate().map(codeBeside()).child(number),
    line = h_flex().h(NUMBER).items_center().text_color(t.dim);
  if (!isWay({ number, link })) return line.child(words);
  return line.child(
    h_flex()
      .id(`${id}-number`)
      .h(NUMBER)
      .max_w_full()
      .gap(3)
      .items_center()
      .map(lightsWords(t, `${id}-number`, { inside: true, y: 0 }))
      .hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        openOut(link, cx);
      })
      .map(tipOn(t, `${id}-number`, linkTip(t, link)))
      .child(words)
      .child(outArrow(t)),
  );
}
