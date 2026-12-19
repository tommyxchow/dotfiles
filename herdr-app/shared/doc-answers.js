// What was picked for each doc's questions, kept once, so the Docs page and the sidebar's To
// answer show the same answer and never send it twice.

import { shared, setShared } from "herdr";

// By doc, and the session that asked, if it said:
// { [doc's key]: { from: { address, name }, said: { [question's key]: { pick, note, sent, copied } } } }.
// `sent` is when it went, `was` is the answer that went before one changed since, and `sending` beside `from` is when a send still under way began.
export const ANSWERS = "tc.docs.answers";
export const answersTo = (doc) => ({ from: null, said: {}, ...shared(ANSWERS)?.[doc.key] });
export function keepAnswers(doc, change) { setShared(ANSWERS, { ...shared(ANSWERS), [doc.key]: { ...answersTo(doc), ...change } }); }
export function say(doc, question, change) {
  const { said } = answersTo(doc);
  keepAnswers(doc, { said: { ...said, [question.key]: { ...said[question.key], ...change } } });
}

// Changed after it was sent, and not sent again yet.
export const isChanged = (answer) => Boolean(answer?.was && !answer.sent);

// hc holds a message while the session's box has a draft in it, so a send can take minutes. One
// not renewed for this long belongs to a page that closed during it.
export const SEND_LIMIT = 60000;
export const sendUnderWay = (doc) => Date.now() - (answersTo(doc).sending ?? 0) < SEND_LIMIT;

// The answers in `went` that still say what the message said: a note can be typed during a send.
export const unchanged = (went, now) => (q) => now[q.key]?.pick === went[q.key].pick && (now[q.key]?.note ?? "").trim() === (went[q.key].note ?? "").trim();
