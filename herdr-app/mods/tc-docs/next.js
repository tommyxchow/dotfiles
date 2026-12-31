// The one thing a doc asks for, as the button that does it: on its card in the list, and under its
// verdict. No host calls, so Node tests it directly.
// - A step for a session, like "Type `yes` in the `nav` session.", opens the session with the words
//   typed in. Sending them is a click of its own (typing.js).
// - A command to run is copied, and so are the words for a session that has closed.
// - On the card, one question with a recommended choice sends that answer, and several fill theirs in and leave
//   Send to the person. A step wins over a question, so a doc whose answer changes rules or
//   settings can ask for it typed, and a choice that can't be undone is only ever opened.

import { needsYou } from "./docs.js";
import { questionsIn, missedSome } from "./questions.js";
import { ownAnswers, useWords } from "./shared/answer-text.js";
import { asName, shownLetter } from "./shared/decision.js";
import { count } from "./shared/format.js";
import { called } from "./shared/session-name.js";
import { plain } from "./shared/markdown.js";

// A doc that says anywhere that something in it is for good, in the ways a writer puts it. One caught by
// mistake only opens to be answered there, so this leans wide.
const FINAL =
  /(?:\b(?:not|cannot|never|no|impossible|without)|n['’]?t)\b[^.]{0,60}\b(?:undo|undone|revers\w+|revert\w*|restor\w+|recover\w*|roll(?:ed)? back|(?:going|way) back|(?:get|take|taken)\b[^.]{0,20}\bback)\b|irreversibl|unrecoverabl|non-?reversibl|permanent|one[- ]way door|\bfor good\b|\bforever\b|\bis final\b|\b(?:lose|lost|delet(?:es?|ed|ing)|eras(?:es?|ed|ing)|wip(?:es?|ed|ing)|destroy\w*|purg(?:e|es|ed|ing)|overwrit\w*|force[- ]push\w*)\b/i;
// Words too common in a doc to mean that, but not in the question itself.
const LIKELY =
  /\b(?:drop(?:s|ped|ping)?|remov(?:es?|ed|ing)|publish\w*|one[- ]way)\b|(?:\b(?:not|cannot|never)|n['’]?t)\b[^.]{0,30}\bchang\w+\b[^.]{0,20}\b(?:later|after|back)\b/i;
const flat = (words) => words.replace(/[*_`]/g, "").replace(/\s+/g, " ");
const checked = new WeakMap(); // Every draw asks.
function forGood(doc, question) {
  if (!checked.has(doc))
    checked.set(
      doc,
      FINAL.test(flat(`${doc.title}. ${doc.verdict?.text ?? ""}. ${doc.body}`)) ||
        LIKELY.test(
          flat(
            doc.blocks
              .slice(question.at, question.options.at(-1).at + 1)
              .map((block) => block.text ?? "")
              .join(". "),
          ),
        ),
    );
  return checked.get(doc);
}
// Reads the doc for that ahead of the draw its card is in, since it goes through all of it: 2ms a doc, and a card for each at once.
export function readForCard(doc) {
  const questions = questionsIn(doc);
  if (questions.length === 1) forGood(doc, questions[0]);
}

const said = (words) => `“${words.trim().replace(/\s+/g, " ")}”`;

// { kind, does }, where `kind` is one of ACTIONS in shared/actions.js and `does` says what a press does, the part that
// matters most first, since a card cuts what has no room: who gets an answer, or else the words. A step also has its `words`, and `to` is the session that gets them or the answer. Null when all there is to do
// is open the doc. `sessions` is doc-session.js's finder, `own` the doc's session and `to` the one its answers go to, each
// { name, address } or null. `left` is which questions "Use recommended" would still answer, and `comments` how many of yours go with an answer.
// `isDone` says whether a question has its answer.
export function nextOf(doc, state, { sessions, own, to, left, comments = 0, isDone = (_question) => false }) {
  if (!needsYou(doc, state)) return null;
  const { step } = doc;
  if (step?.kind === "run") return { kind: "copy", words: step.words, does: `Copies ${said(step.words)}` };
  if (step) {
    const { words } = step,
      found = step.session === null ? own : sessions.named(step.session),
      name = called(found?.name ?? step.session, found?.address);
    if (found?.address) return { kind: "type", words, to: found, does: `Types ${said(words)} in ${name}, unsent` };
    const closed = step.sure && name;
    return {
      kind: "copy",
      words,
      does: `Copies ${said(words)}${closed ? `, since ${name} has closed` : ""}`,
      ...(closed && { closed }),
    };
  }
  const questions = questionsIn(doc);
  if (
    !questions.length ||
    !to?.address ||
    !left.length ||
    missedSome(doc) ||
    questions.some((q) => !q.options.some((o) => o.recommended))
  )
    return null;
  const n = left.length;
  const alone = questions.filter((q) => q.alone),
    theirs = alone.filter((q) => !isDone(q));
  if (alone.length && questions.length > 1)
    return {
      kind: "fill",
      label: useWords(n, true),
      does: `Picks ${n} recommended answer${n === 1 ? "" : "s"}, unsent${theirs.length ? `. ${ownAnswers(theirs.map(({ id, title }) => id ?? said(title)))}` : ""}`,
    };
  if (questions.length > 1)
    return {
      kind: "fill",
      does: `Picks ${left.length < questions.length ? `${left.length} more` : left.length === 2 ? "both" : `all ${left.length}`} recommended answers, unsent`,
    };
  const option = questions[0].options.find((o) => o.recommended),
    words = asName(plain(option.label.text));
  // One found only by its name might be another session, so it's sent from the doc, where the bar says who gets it.
  if (forGood(doc, questions[0]) || to.guessed) return null;
  return {
    kind: "send",
    to,
    does: `Sends ${called(to.name, to.address)} ${said(`${shownLetter(option.letter)}${words ? `. ${words}` : ""}`)}${comments ? ` with your ${count(comments, "comment")}` : ""}`,
  };
}
