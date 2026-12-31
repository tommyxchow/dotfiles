// What's being typed in Docs as it's reloaded, from any of its boxes. Each says which page it's on as `page`, which box it
// is as `box`, and what else that one needs.

import { keepTyped } from "./comment-store.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { Standing } from "./shared/own-words.js";
import { standsForRequest } from "./shared/request-words.js";
import { handsOver, stillOver, waitingFor } from "./handed-over.js";
import { docOf, keepNote, noteKeyOf, noteOf } from "./note-store.js";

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
      const doc = docOf(was.page);
      return { doc, key: noteKeyOf(doc, was) };
    },
    { doc, key } = at();
  return new Standing(left, {
    names: [nameOfAsked({ path: doc.path, key })],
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
  keeps: ({ comment }, words, had) => comment && keepTyped(comment, words, had),
  saver: (left) => SAVERS[left.was.box]?.(left) ?? null,
});
