// Where a doc's questions are on its page, and what they ask away from it. What counts as one is in
// shared/questions.js. No host calls, so Node tests it directly.

import { plain } from "./shared/markdown.js";
import { questionsIn } from "./shared/questions.js";
import { BARE_ASK } from "./shared/verdict.js";
import { numbered, withoutLead } from "./docs.js";

export { isAnswered, answerText } from "./shared/answer-text.js";
export { questionsIn, missedSome, questionsToSave, recallQuestions } from "./shared/questions.js";

// The questions left for you by the button that takes every recommended choice at once, where it takes any.
const recommends = (q) => q.options.some((o) => o.recommended);
export const leavesOut = (questions) =>
  questions.some((q) => !q.alone && recommends(q)) ? questions.filter((q) => q.alone && recommends(q)) : [];

// Where a question's own words are: at its title, or at its first choice where the title is over the
// question before it too, as one "## Picks" is over 1a, 1b, 2a and 2b.
const wordsAt = (all, q) => (q.at <= (all[all.indexOf(q) - 1]?.options.at(-1).at ?? -1) ? q.options[0].at : q.at);
// Where to start reading a question: at the pictures and tables right above it, which are what it's
// about, or above the first of a run of questions that share them. With none there, at its own words.
export function startOf(doc, question) {
  const all = questionsIn(doc),
    own = (q) => wordsAt(all, q),
    shows = (i) => ["image", "table"].includes(doc.blocks[i]?.kind);
  let first = question;
  for (let i = all.indexOf(question) - 1; i >= 0 && all[i].options.at(-1).at + 1 === own(first); i--) first = all[i];
  let at = own(first);
  while (shows(at - 1)) at--;
  return at < own(first) ? at : own(question);
}
// The picture a question is about, as its block's index, which the Inbox shows under it: the last one over its choices, from its own
// words on, or else the one right above those. With none there it's the first among the choices, or the one it shares with the
// questions before it. -1 is none.
export function pictureOf(doc, question) {
  const all = questionsIn(doc),
    own = wordsAt(all, question),
    [first, last] = [question.options[0].at, question.options.at(-1).at],
    isPicture = (i) => doc.blocks[i]?.kind === "image";
  const back = (at, to) => {
    while (at >= to && !isPicture(at)) at--;
    return at >= to ? at : -1;
  };
  const before = all[all.indexOf(question) - 1],
    shows = (i) => ["image", "table"].includes(doc.blocks[i]?.kind);
  let top = own;
  while (shows(top - 1)) top--;
  // Right under the last choice of one that has a picture for each, it's that choice's.
  if (
    before &&
    top - 1 === before.options.at(-1).at &&
    doc.blocks.slice(before.options[0].at, top).some(({ kind }) => kind === "image")
  )
    top = own;
  const over = back(first - 1, top);
  if (over >= 0) return over;
  for (let i = first; i <= last; i++) if (isPicture(i)) return i;
  const start = startOf(doc, question);
  if (!before || start > before.at) return -1;
  // A run of questions under one picture: only what's over the first of them, and none of what's theirs.
  let at = start;
  while (shows(at)) at++;
  return back(at - 1, start);
}
// And where each choice has one of its own under it, those, as { index, letter } in the order of the choices, or else none of them.
export function picturesOf(doc, { options }) {
  const own = options.map(({ at, letter }, i) => {
    const to = options[i + 1]?.at ?? at + 2, // What's further under the last one can be the next question's.
      index = doc.blocks.findIndex(({ kind }, n) => n > at && n < to && kind === "image");
    return { index, letter };
  });
  return own.length > 1 && own.every(({ index }) => index >= 0) ? own : [];
}
// Where each question starts, going through them in order: at what it's about, or at its own words where that's shared
// with the one before, which has started there already.
const starts = new WeakMap();
export function startsIn(doc) {
  const all = questionsIn(doc);
  if (!starts.has(doc))
    starts.set(
      doc,
      all.map((question, i) => {
        const start = startOf(doc, question);
        return i && start <= all[i - 1].options.at(-1).at ? wordsAt(all, question) : start;
      }),
    );
  return starts.get(doc);
}
// Where a question after the first begins, as block indexes, for the line that sets it off from the one
// before: at what it's about, or at its own words where that's shared, and above a heading right over it.
const begins = new WeakMap();
export function breaksIn(doc) {
  if (begins.has(doc)) return begins.get(doc);
  const at = startsIn(doc)
    .slice(1)
    .map((own, i) => {
      const after = questionsIn(doc)[i].options.at(-1).at;
      return own - 1 > after && /^h\d$/.test(doc.blocks[own - 1].kind) ? own - 1 : own;
    });
  begins.set(doc, new Set(at));
  return begins.get(doc);
}
// What a doc asks, for a list that shows it away from the doc: its verdict's words, or where those are only numbers, as in
// "needs you: 41 and 42" or "answer question 41", the questions themselves. A doc can lose its verdict, or be read half written, while a list
// drawn from an older read still has it, and then it's only its title.
export function askOf(doc) {
  if (!doc.verdict) return doc.title;
  const words = withoutLead(doc.verdict.text),
    said = plain(words);
  if (!BARE_ASK.test(said)) return words;
  const asked = questionsIn(doc),
    spelled = ({ id, title }) => `${id}. ${title}${/[.?!…:][)"”’]*$/.test(title) ? "" : "."}`;
  // One the doc doesn't have, like one only on HQ's board, keeps its number. Between a range's two ends only the doc's own count.
  const all = [...said.matchAll(/(\d+)(?:(?: to |-|–)(\d+))?/g)].map(([, from, to]) => {
    const some = asked.filter(({ id }) => (to ? Number(id) >= Number(from) && Number(id) <= Number(to) : id === from)),
      named = some.length > 0;
    if (to && !named) return { named, words: `Questions ${from} to ${to}.` };
    const lost = (id) => (!id || some.some((q) => q.id === id) ? [] : [`Question ${id}.`]);
    return { named, words: [...lost(from), ...some.map(spelled), ...lost(to)].join(" ") };
  });
  return all.some(({ named }) => named) ? all.map(({ words }) => words).join(" ") : numbered(said);
}

// "wait=<path> from t14k": the doc, and the terminal whose session asks.
export function splitAsk(words) {
  const m = /^(.*\.md)\s+from(?:\s+([\w./-]+))?\s*$/i.exec(words);
  return m ? { path: m[1], from: m[2] ?? null } : { path: words, from: null };
}
