// The search of the Docs page, over the words of every doc that store.js has ready (shared/words.js), and what a doc's are.

import { aboutOf, KINDS } from "./about.js";
import { MONTHS, needsYou, startOf, statusOf } from "./docs.js";
import { lineOf, lineSoon } from "./shared/found-line.js";
import { DAYS, daysAgo } from "./shared/format.js";
import { formsOf } from "./shared/word-forms.js";
import { isInText, look, typedIn } from "./shared/words.js";

// Every way a person would write the day a doc was saved.
export function dayWords(at, now) {
  const d = new Date(at),
    days = daysAgo(at, now),
    [month, date, year] = [d.getMonth(), d.getDate(), d.getFullYear()],
    two = (n) => String(n).padStart(2, "0");
  return `${MONTHS[month]} ${date} ${DAYS[d.getDay()]} ${month + 1}/${date} ${year}-${two(month + 1)}-${two(date)} ${days <= 0 ? "today" : days === 1 ? "yesterday" : ""}`.toLowerCase();
}

// Where `text` next holds `word`, with a number matched whole: 2 isn't in 12 or 2026.
function indexOfWord(text, word, from = 0) {
  const digit = (c) => c >= "0" && c <= "9";
  for (let i = text.indexOf(word, from); i >= 0; i = text.indexOf(word, i + 1)) {
    if (!(digit(word[0]) && digit(text[i - 1])) && !(digit(word.at(-1)) && digit(text[i + word.length]))) return i;
  }
  return -1;
}
const has = (text, word) => indexOfWord(text, word) >= 0;

// A doc as the searches know it (shared/words.js). Nearly every file is a `plan.md`, so that name says nothing. `text` is its file's.
export function wordsIn({ path, title, task, at, blocks }, text) {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return {
    key: path,
    title,
    named: [task, file.toLowerCase() !== "plan.md" && file].filter(Boolean).join(" "),
    heads: blocks.flatMap((block) => (/^h[1-6]$/.test(block.kind) ? [block.text] : [])).join("\n"),
    text,
    at,
  };
}
// What the page says of a doc that isn't in its words: what kind it is, when it was saved, and whether it's new or needs you.
const facts = new WeakMap(); // Kept for each doc, for the day it is.
const STANDS = "nothing needs you unread new changed",
  FACTS =
    `${KINDS.map(({ one }) => one).join(" ")} ${MONTHS.join(" ")} ${DAYS.join(" ")} today yesterday ${STANDS}`.toLowerCase();
const isMonth = (word) => word.length > 2 && MONTHS.some((month) => month.toLowerCase().startsWith(word));
// How the docs stand, for a search with a word that could be about that. It's what else a draw's results go by, and the state itself is a new
// copy each time it's read.
export const standingFor = (query, docs, state) =>
  typedIn(query).some(({ chunk }) => chunk.length > 1 && (STANDS.includes(chunk) || "nothing".startsWith(chunk)))
    ? docs.map((doc) => `${statusOf(doc, state)}${needsYou(doc, state)}`).join()
    : "";
function factsOf(docs, many, state, now, query) {
  const today = startOf(now, 0),
    byPath = new Map(docs.map((doc) => [doc.path, doc]));
  const ofMonth = typedIn(query).some(({ word }) => isMonth(word)); // "dec 2", where a 2 by itself is no day.
  const alwaysOf = (doc) => {
    if (facts.get(doc)?.today !== today)
      facts.set(doc, { today, says: `${aboutOf(doc).kind.one} ${dayWords(doc.at, now)}`.toLowerCase() });
    return facts.get(doc).says;
  };
  const standsOf = (doc, said) => {
    const status = statusOf(doc, state),
      asksNothing = doc.verdict && doc.verdict.kind !== "needs" && said.length > 3 && "nothing".startsWith(said);
    return [asksNothing && "nothing", needsYou(doc, state) && "needs you", status !== "read" && `unread ${status}`]
      .filter(Boolean)
      .join(" ");
  };
  return {
    among: docs.length < many ? byPath : null,
    might: (said) =>
      (said.length > 1 || (/\d/.test(said) && ofMonth)) &&
      (/\d/.test(said) || formsOf(said).some((form) => FACTS.includes(form))),
    has({ key }, said) {
      const doc = byPath.get(key);
      if (!doc) return false;
      return (
        formsOf(said).some((form) => has(alwaysOf(doc), form)) ||
        (STANDS.includes(said) && has(standsOf(doc, said), said))
      );
    },
  };
}
// The docs that have every word of `query`, in any form, in the title, the folder, a heading, the text, the day or how they stand, as
// { hits, isWhole, said }, best first. `text` is what a doc says, and of one found by that `place()` is the line, { line, says, spots }. With `isWhole` off none has them all, and
// these have the most of them. `words` is every word of the docs, and `said` is for marking what was found (spotsIn).
// It runs on every draw, and Herdr stops a draw that takes too long. So a row finds its line only when it's drawn.
export function searchDocs(docs, query, state, words, now = Date.now()) {
  const said = look(query, [words], factsOf(docs, words.size, state, now, query)),
    byPath = new Map(docs.map((doc) => [doc.path, doc])),
    hits = [];
  for (const hit of said?.by[0] ?? []) {
    const doc = byPath.get(hit.thing.key);
    if (!doc) continue;
    const inText = isInText(hit);
    hits.push({
      doc,
      inText,
      text: hit.thing.text,
      // Undefined for one that comes with the next draw. With no `draw` it's looked for right away.
      place: (draw = null) => (!inText ? null : draw ? lineSoon(hit.thing, said, draw) : lineOf(hit.thing, said)),
    });
  }
  return { hits, isWhole: !said || said.isWhole, said };
}
