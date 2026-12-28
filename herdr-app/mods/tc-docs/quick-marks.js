// A mark is a comment. Its id tells it apart from the same words typed by hand, even after a reload.
import { toggleButton } from "./shared/buttons.js";
import { commentId } from "./shared/comments.js";
import { into } from "./shared/doc-comments.js";
import { ROW } from "./shared/look.js";
import { swap } from "./shared/motion.js";
import { WHOLE, anchorOf, commentsOn, keepComments, placeOf } from "./comment-store.js";
import { questionsIn, startsIn } from "./questions.js";

const marks = [
  { name: "love", text: "Love it", icon: "heart" },
  { name: "not", text: "Not this", icon: "thumbs-down" },
  { name: "why", text: "Don't get it", icon: "question" },
];
export const MARKS_WIDE = marks.length * (ROW + 2); // Each follows another button in the bar.

// Include the pictures above the question and under its last choice, even after it was answered.
export function asksHere(doc, index) {
  return questionsIn(doc).some((q, i) => {
    const last = q.options.at(-1).at;
    return index >= startsIn(doc)[i] && (index <= last || (index === last + 1 && doc.blocks[index]?.kind === "image"));
  });
}

export function quickMarks(
  t,
  comments,
  doc,
  where,
  { index = WHOLE, corner = undefined, words = null, current = null, edit = (id) => comments.edit(doc, id) } = {},
) {
  const saved = commentsOn(doc);
  return marks.map(({ name, text, icon }) => {
    const button = `${where}-${name}`,
      path = `mods/tc-docs/${icon}`,
      prefix = `mark-${name}-`,
      waiting = ({ list, drafts }) => {
        return list.findLast((c) => {
          if (!c.id.startsWith(prefix) || c.sent || c.was || c.text !== text) return false;
          if (words !== null && c.on.text !== words) return false;
          if (comments.box?.id === c.id && (comments.box.typed || comments.box.text !== text)) return false;
          const at = placeOf(doc, c.on);
          return !at.changed && at.index === index && !drafts.some((d) => d.id === c.id) && !comments.since?.(doc, c);
        });
      },
      found = waiting(saved),
      press = (cx) => {
        cx.stop_propagation();
        if (comments.seen !== doc || (current && !current())) return;
        comments.mustBeHere();
        // Another page can edit or send it between drawing the button and pressing it.
        const now = commentsOn(doc);
        if (waiting(now)?.id !== found?.id) return;
        if (found) {
          if (comments.box?.id === found.id) comments.shut();
          comments.remove(doc, found.id);
        } else {
          const id = prefix + commentId(),
            on = anchorOf(doc, index);
          // The anchor already quotes its part in the message. Quote just the selected words.
          if (words !== null) on.text = words;
          keepComments(doc, { list: into(now.list, { id, on, text }) });
          if (name !== "love") {
            edit(id);
            comments.box.quick = true;
          }
        }
        cx.notify();
      };
    return toggleButton(
      button,
      name === "love" ? swap(t, `${button}-fill`, found, `${path}.svg`, `${path}-fill.svg`) : `${path}.svg`,
      Boolean(found),
      found ? `Take back “${text}”` : text,
      t,
      press,
      false,
      corner,
    );
  });
}
