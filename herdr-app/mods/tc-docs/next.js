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
import { plain } from "./shared/markdown.js";

// Room for a word or two, or a short command, on a button. Anything longer is named instead.
const SHORT = 24;
export const quoted = (words, name) => (words.length <= SHORT && !words.includes("\n") ? `“${words}”` : name);
// A doc that says anywhere that something in it is for good, in the ways a writer puts it. One caught by
// mistake only opens to be answered there, so this leans wide.
const FINAL = /(?:\b(?:not|cannot|never|no)|n['’]?t)\b[^.]{0,60}\b(?:undo|undone|revers\w+|revert\w*|restor\w+|recover\w*|roll(?:ed)? back|(?:going|way) back|(?:get|take|taken)\b[^.]{0,20}\bback)\b|irreversibl|unrecoverabl|non-?reversibl|permanent|one[- ]way door|\bfor good\b|\bforever\b|\bis final\b|\b(?:lose|deletes?|erases?|wipes?)\b/i;
const checked = new WeakMap(); // Every draw asks.
function forGood(doc) {
  if (!checked.has(doc)) checked.set(doc, FINAL.test(`${doc.title}. ${doc.verdict?.text ?? ""}. ${doc.body}`.replace(/[*_`]/g, "").replace(/\s+/g, " ")));
  return checked.get(doc);
}

// `sessions` is doc-session.js's finder, `own` the doc's session and `to` the one its answers go to,
// each { name, address } or null. `left` is which questions "Use recommended" would still answer.
export function nextOf(doc, state, { sessions, own, to, left }) {
  if (!needsYou(doc, state)) return null;
  const { step } = doc;
  if (step?.kind === "run") return { kind: "copy", words: step.words, label: `Copy ${quoted(step.words, "the command")}` };
  if (step) {
    const found = step.session === null ? own : sessions.named(step.session), name = found?.name ?? step.session;
    if (found?.address) return { kind: "type", words: step.words, to: found, label: `Open ${name} with ${quoted(step.words, "the prompt")} typed` };
    return { kind: "copy", words: step.words, label: `Copy ${quoted(step.words, "the prompt")}`, ...(step.sure && name && { closed: name }) };
  }
  const questions = questionsIn(doc);
  if (!questions.length || !to?.address || !left.length || missedSome(doc) || questions.some((q) => !q.options.some((o) => o.recommended))) return null;
  if (questions.length > 1) return { kind: "fill", label: left.length === questions.length ? `Use all ${left.length} recommended` : `Use ${left.length} recommended` };
  const option = questions[0].options.find((o) => o.recommended), words = plain(option.label.text).replace(/\.$/, "");
  if (forGood(doc)) return null;
  return { kind: "answer", to, label: `Send ${option.letter}${words ? `: ${words}` : ""}` };
}
