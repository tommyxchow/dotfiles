// A mark is a comment. Its id tells it apart from the same words typed by hand, even after a reload.
import { toggleButton } from "./shared/buttons.js";
import { commentId } from "./shared/comments.js";
import { MARKS, into, markId } from "./shared/doc-comments.js";
import { ROW } from "./shared/look.js";
import { hash, inShort } from "./shared/markdown.js";
import { swap } from "./shared/motion.js";
import { WHOLE, anchorOf, commentsOn, keepComments, placeOf } from "./comment-store.js";
import { questionsIn, startsIn } from "./questions.js";

// The words a mark is on, kept beside its part (`anchorOf`), which stays as it is or a save would move the mark to another. They're cut short
// as Comment does, so `of` tells two long selections apart. Until 12/28 all of them were in place of the part's own words.
const onWords = (words) => ({ words: inShort(words), of: hash(words) }),
  isOn = (on, words) => (words === null ? !on.of : on.of ? on.of === hash(words) : on.text === words);
const marks = [
  { name: "love", icon: "heart" },
  { name: "not", icon: "thumbs-down" },
  { name: "why", icon: "question" },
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
  return marks.map(({ name, icon }) => {
    const text = MARKS[name],
      button = `${where}-${name}`,
      path = `mods/tc-docs/${icon}`,
      prefix = markId(name),
      waiting = ({ list, drafts }) => {
        // One whose box is still open is only a draft.
        const added = list.filter((c) => !drafts.some((d) => d.id === c.id)),
          open = drafts.filter((d) => !list.some((c) => c.id === d.id));
        return [...added, ...open].findLast((c) => {
          if (!c.id.startsWith(prefix) || c.sent || c.was || c.text !== text) return false;
          if (!isOn(c.on, words)) return false;
          if (comments.box?.id === c.id && (comments.box.typed || comments.box.text !== text)) return false;
          const at = placeOf(doc, c.on);
          return !at.changed && at.index === index && !comments.since?.(doc, c);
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
        if (index === WHOLE) comments.reacts?.();
        if (found) {
          comments.remove(doc, found.id);
        } else {
          const id = prefix + commentId(),
            on = { ...anchorOf(doc, index), ...(words !== null && onWords(words)) };
          // The other two take a reason, so they're a comment you're still writing until their box closes. Added at once, a Send from elsewhere
          // took the mark while you typed, and Cancel took it for an edit.
          if (name === "love") {
            keepComments(doc, { list: into(now.list, { id, on, text }) });
            if (index === WHOLE) comments.loves?.(id);
          } else {
            comments.ownMark = id;
            keepComments(doc, { drafts: [...now.drafts, { id, on, text }] });
            edit(id);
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
