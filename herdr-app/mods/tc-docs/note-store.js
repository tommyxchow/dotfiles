// Where a doc keeps the note you type for one of its questions. It needs none of the doc. Its box and everything else of an answer are in answers.js.

import { home } from "herdr";
import { MOVED, answersTo, keepAnswers, keyNow, say } from "./shared/doc-answers.js";
import { read } from "./shared/one-read.js";
import { slash } from "./shared/doc-paths.js";
import { sameQuestion } from "./shared/answer-text.js";
import { addTo, isOut } from "./shared/sent-back.js";
import { askAgain, asksNext, isDone, publishNeeds } from "./store.js";

export const pathOf = (key) => key.replace(/^~(?=\/)/, slash(home()));
// Where the doc that's at `key` now was before. The Inbox can still have it there, until it has drawn again.
export const pathsBefore = (key) =>
  Object.keys(read(MOVED) ?? {})
    .filter((from) => keyNow(from) === key)
    .map(pathOf);
// The doc a page of Docs shows, as far as its answers go by it. It can have gone to another folder since.
export function docOf(page) {
  const key = keyNow(page);
  return { key, path: pathOf(key) };
}
// Who was told of its last round stays with it. `asked` is what to know the question by (`knownBy` in sent-back.js).
const about = (doc, key, asked) => ({ ...answersTo(doc).said[key]?.asked, ...asked });

// A pick or a note for one that's with its session, which asks again until that has gone or is taken back. False for any other.
export function adds(doc, key, change, asked) {
  const { said } = answersTo(doc),
    next = addTo(said[key], change);
  if (!next) return false;
  const asks = !next.sent && isDone(doc);
  keepAnswers(doc, {
    said: { ...said, [key]: { ...next, asked: about(doc, key, asked) } },
    ...(asks && asksNext(false)),
  });
  if (asks) askAgain(doc, false);
  return true;
}
// `over(note)` gives the words to keep, `note` being those kept now, or null for ones that went.
export function keepNote(doc, key, { over, read, asked }) {
  const kept = answersTo(doc).said[key],
    note = over(kept?.sent ? null : kept?.note);
  if (adds(doc, key, { note, read }, asked)) return;
  if (!kept?.sent) say(doc, { key }, { note, read, returned: false, asked: about(doc, key, asked) });
  // The sidebar sent the answer while this was being typed, so the note still has to go.
  else if (note.trim() !== (kept.note ?? "").trim()) {
    askAgain(doc); // First: Herdr can stop this in between, and the next try finds an answer that isn't sent.
    say(doc, { key }, { note, read, words: null, sent: null, back: false });
    publishNeeds();
  }
}
// What its box shows of that.
export function noteOf(doc, key) {
  const answer = answersTo(doc).said[key];
  return isOut(answer) ? "" : (answer?.note ?? "");
}

// Which of a doc's answers has the note a box had, by what that said of itself as Docs was reloaded: its question can be worded another way since, and then
// its note has gone along (`reword` in answers.js). A pick stays where it was. With more than one it could be, it's the old one, and never someone else's.
export function noteKeyOf(doc, { key, asked, words }) {
  const { said } = answersTo(doc);
  if (said[key]?.note?.trim() || !asked || !words.trim()) return key;
  const isIts = (one) =>
      !one.sent &&
      Boolean(one.note?.trim()) &&
      (asked.id ? one.asked?.id === asked.id : !one.asked?.id && one.note === words) &&
      sameQuestion(one.asked?.title ?? "", asked.title),
    its = Object.keys(said).filter((other) => other !== key && isIts(said[other]));
  return its.length === 1 ? its[0] : key;
}
