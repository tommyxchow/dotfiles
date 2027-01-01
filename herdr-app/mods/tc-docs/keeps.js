// What's being typed in Docs as it's reloaded, from any of its boxes. Each says which page it's on as `page`, which box it
// is as `box`, and what else that one needs.

import { keepTyped } from "./comment-store.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { Standing } from "./shared/own-words.js";
import { standsForRequest } from "./shared/request-words.js";
import { handsOver, stillOver, waitingFor } from "./handed-over.js";
import { docOf, keepNote, noteKeyOf, noteOf, pathsBefore } from "./note-store.js";
import { keyNow } from "./shared/doc-answers.js";

// A doc can move while its words are still with the stand-in, and another can be written at its old path after that. So they go by where it is from the
// moment that's seen: before each letter is kept, and as the page sees it (`goAlong`), when no letter came in between.
const goesAlong = (was) => {
  if (was.page) was.page = keyNow(was.page);
  if (was.comment) was.comment.key = keyNow(was.comment.key);
};
// The Inbox can still have a note's doc where it was before, so its box goes by all of those. `names` is its question as it was worded when this was made, and it can have been put another way since.
class NoteStanding extends Standing {
  isFor(names) {
    const { was } = this.left,
      doc = docOf(was.page),
      { key, path } = doc;
    return [path, ...pathsBefore(key)].some((path) =>
      [...this.names, noteKeyOf(doc, was)].some((question) => names.includes(nameOfAsked({ path, key: question }))),
    );
  }
}

// A question on Home or on its own page. What's kept of it by the sidebar alone isn't known here, and that one joins both.
function ofAsked(left) {
  const { was } = left,
    { id, name, ask } = was,
    note = () => stillOver(name) ?? waitingFor(id, name);
  if (!ask) return null; // One from before 12/26.
  return new Standing(left, {
    names: [name, ...namesOfAsked(ask)],
    note: note(),
    take: (words, had, how) => handsOver({ id, name, ask, read: was.read }, note(), words, had, how),
  });
}
// A question in a doc, whose note is kept without any of the doc. Both can have moved since the last letter.
function ofNote(left) {
  const { was } = left,
    at = () => {
      goesAlong(was);
      const doc = docOf(was.page);
      return { doc, key: noteKeyOf(doc, was) };
    },
    { doc, key } = at();
  return new NoteStanding(left, {
    names: [key],
    note: noteOf(doc, key),
    take: (words, had, { over }) => {
      const { doc, key } = at();
      was.key = key; // Herdr can stop the save right after it, and with the note changed by then its question isn't found again.
      keepNote(doc, key, { over: (now) => over(now, had, words), read: was.read, asked: was.asked });
    },
  });
}
const SAVERS = { request: standsForRequest, own: ofAsked, note: ofNote };

export const keeps = new KeepTyping("tc-docs", {
  keeps: (was, words, had) => {
    goesAlong(was);
    if (was.comment) keepTyped(was.comment, words, had);
  },
  saver: (left) => SAVERS[left.was.box]?.(left) ?? null,
});
// What the page asks as it sees that docs moved.
export function goAlong() {
  const { left } = keeps.now;
  if (left?.was) goesAlong(left.was);
}
