// Where a doc's questions are on its page, and what they ask away from it. What counts as one is in
// shared/questions.js. No host calls, so Node tests it directly.

import { plain } from "./shared/markdown.js";
import { questionsIn } from "./shared/questions.js";
import { BARE_ASK, numbered, withoutLead } from "./docs.js";

export { isAnswered, answerText } from "./shared/answer-text.js";
export { questionsIn, missedSome } from "./shared/questions.js";

// Where a question's own words are: at its title, or at its first choice where the title is over the
// question before it too, as one "## Picks" is over 1a, 1b, 2a and 2b.
const wordsAt = (all, q) => (q.at <= (all[all.indexOf(q) - 1]?.options.at(-1).at ?? -1) ? q.options[0].at : q.at);
// Where to start reading a question: at the pictures and tables right above it, which are what it's
// about, or above the first of a run of questions that share them. With none there, at its own words.
export function startOf(doc, question) {
  const all = questionsIn(doc), own = (q) => wordsAt(all, q), shows = (i) => ["image", "table"].includes(doc.blocks[i]?.kind);
  let first = question;
  for (let i = all.indexOf(question) - 1; i >= 0 && all[i].options.at(-1).at + 1 === own(first); i--) first = all[i];
  let at = own(first);
  while (shows(at - 1)) at--;
  return at < own(first) ? at : own(question);
}
// Where each question starts, going through them in order: at what it's about, or at its own words where that's shared
// with the one before, which has started there already.
const starts = new WeakMap();
export function startsIn(doc) {
  const all = questionsIn(doc);
  if (!starts.has(doc)) starts.set(doc, all.map((question, i) => { const start = startOf(doc, question); return i && start <= all[i - 1].options.at(-1).at ? wordsAt(all, question) : start; }));
  return starts.get(doc);
}
// Where a question after the first begins, as block indexes, for the line that sets it off from the one
// before: at what it's about, or at its own words where that's shared, and above a heading right over it.
const begins = new WeakMap();
export function breaksIn(doc) {
  if (begins.has(doc)) return begins.get(doc);
  const at = startsIn(doc).slice(1).map((own, i) => {
    const after = questionsIn(doc)[i].options.at(-1).at;
    return own - 1 > after && /^h\d$/.test(doc.blocks[own - 1].kind) ? own - 1 : own;
  });
  begins.set(doc, new Set(at));
  return begins.get(doc);
}
// What a doc asks, for a list that shows it away from the doc: its verdict's words, or where those are only numbers, as in
// "needs you: 41 and 42" or "answer question 41", the questions themselves.
export function askOf(doc) {
  const words = withoutLead(doc.verdict.text), said = plain(words);
  if (!BARE_ASK.test(said)) return words;
  const asked = questionsIn(doc), spelled = ({ id, title }) => `${id}. ${title}${/[.?!…:][)"”’]*$/.test(title) ? "" : "."}`;
  // One the doc doesn't have, like one only on HQ's board, keeps its number. Between a range's two ends only the doc's own count.
  const all = [...said.matchAll(/(\d+)(?:(?: to |-|–)(\d+))?/g)].map(([, from, to]) => {
    const some = asked.filter(({ id }) => (to ? Number(id) >= Number(from) && Number(id) <= Number(to) : id === from)), named = some.length > 0;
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
