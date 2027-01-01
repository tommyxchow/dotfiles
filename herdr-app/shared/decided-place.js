// Where something decided is told whole: its doc, at that question, for every list of decisions (Today, Activity and the Inbox). No Herdr imports, so
// Node can test it.

import { wholeDoc } from "./activity.js";
import { sameQuestion } from "./answer-text.js";

const DOC = /\.md$/i,
  NOTES = /^for the next session\b/i;
const wordsOf = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Of an entry of the log, the decision that answers `asked`, or its only one, as { entry, id, key, title, pick, path }. One you made in your own words has
// only its entry, and the doc that goes with it if there is one.
export function decisionFrom(entry, asked = null) {
  const answers = entry.answers ?? [],
    one =
      (asked && answers.find(({ title }) => title && sameQuestion(title, asked))) ||
      (answers.length === 1 && answers[0]);
  return {
    entry: entry.id,
    ...(one && { id: one.id, key: one.key, title: one.title, pick: one.pick }),
    path: (one && one.doc) || entry.links?.map(wholeDoc).find((link) => DOC.test(link)) || null,
  };
}
// Which of a doc's pieces has it, or -1. A doc is rewritten once a question is answered, so the question itself is often gone and one line says what was
// picked, like "45a, on December 31". A number under 10 can be any list's, so that one goes by its words.
export function pieceWith(blocks, { id = "", title = "", pick = "" }) {
  // What a doc keeps for the next agent is at its end, and nobody else should land there.
  const notes = blocks.findIndex(({ kind, text }) => /^h\d$/.test(kind) && NOTES.test(text ?? "")),
    read = notes === -1 ? blocks : blocks.slice(0, notes),
    said = read.map(({ kind, text, line }) => (kind === "front" ? "" : (line ?? text ?? ""))),
    find = (pattern) => said.findIndex((text) => pattern.test(text)),
    asked = wordsOf(title);
  if (/^\d{2,}$/.test(id))
    for (const mark of [pick && id + pick, `${id}[a-z]`, `question ${id}`]) {
      const at = mark ? find(new RegExp(`(?<![\\w#/.-])${mark}(?![\\w/-])`, "i")) : -1;
      if (at !== -1) return at;
    }
  return asked ? said.findIndex((text) => ` ${wordsOf(text)} `.includes(` ${asked} `)) : -1;
}
