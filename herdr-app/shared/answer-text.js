// The words an answer goes out in, from the Docs page and from the sidebar. No host calls, so
// Node tests it directly.

import { byText } from "./by-text.js";

// `said` is { [question's key]: { pick, note } }, and `words` for a choice that went to HQ and that the
// doc words another way.
export const DONE = "Done"; // What answers something to do that has nothing to pick.
export const isAnswered = (answer) => Boolean(answer?.pick || answer?.words || answer?.note?.trim());

// What the button that takes `n` recommended choices at once says, `skips` being whether it leaves one that needs an answer of its own.
// Then it never says "all", since a question it left read as one it had missed. Shorter ones follow, for less room.
export const useWays = (n, skips) =>
  skips
    ? [`Use ${n} recommended`, `Use ${n}`]
    : n > 1
      ? ["Use all recommended", "Use recommended", "Use all"]
      : ["Use recommended", "Use pick"];
export const useWords = (n, skips) => useWays(n, skips)[0];
export const OWN_ANSWER = "Can't be undone, so it needs its own answer"; // Why it's left.
// The same in that button's tooltip, for the questions with these numbers.
export const ownAnswers = (ids) =>
  ids.length > 1
    ? `${ids.join(", ")} can't be undone, so they need their own answers`
    : `${ids[0]} can't be undone, so it needs its own answer`;

// And for a question with no choices, which that button can't take either.
export const NO_CHOICES = "Nothing to pick here, so it needs your own words";
export const wordless = (ids) =>
  ids.length > 1
    ? `${ids.join(", ")} have nothing to pick, so they need your own words`
    : `${ids[0]} has nothing to pick, so it needs your own words`;

// Whether two lists word a choice the same, but for case, marks and a full stop. Words in common aren't
// enough, since "Do not publish" and "Publish now" share one.
export const alike = byText((words) =>
  words
    .toLowerCase()
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:!?]+$/, ""),
);
export const says = (options, letter) => {
  const option = options.find((o) => o.letter === letter);
  return option?.label || option?.why || "";
};
export function sameChoice(letter, from, to) {
  const words = alike(says(from, letter));
  return Boolean(words) && alike(says(to, letter)) === words;
}
// Whether two titles ask the same thing: every word the same and in the same order, but for how it's written and
// a few words that add nothing. One word more, less or moved can turn a yes around, as "enable" and "disable" do, so
// anything else is another question. One of those words with a capital past the title's start can be a name, like IT, and
// "go" adds nothing only where it ends one, as in "which way should it go", since "go live" and "the go service" mean it.
const ADDS_NOTHING = new Set(["the", "should", "we", "it"]);
const wordsOf = (title) =>
  (title ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .split(/\s+/)
    .map((word) => word.replace(/^[*_`"\u201c\u201d'([]+|[*_`"\u201c\u201d')\],.;:!?\u2026]+$/g, ""))
    .filter((word) => word && !/^[-\u2013\u2014]+$/.test(word));
const allOf = (title) => wordsOf(title).join(" ").toLowerCase();
const wordsIn = (title) =>
  wordsOf(title)
    .filter(
      (word, i, all) =>
        !(
          ADDS_NOTHING.has(i || /^[A-Z]{2}/.test(word) ? word : word.toLowerCase()) ||
          (word === "go" && i === all.length - 1 && /^(?:it|we)$/i.test(all[i - 1] ?? ""))
        ),
    )
    .join(" ")
    .toLowerCase();
export const sameQuestion = (one, other) =>
  wordsIn(one)
    ? wordsIn(one) === wordsIn(other) || allOf(one) === allOf(other)
    : Boolean(one) && alike(one) === alike(other ?? "");
// Whether one whole sentence of `told` says just what `asked` does, but for when to do it. A sentence that's only a part of it leaves the rest unsaid, and
// under five words can be anyone's, like "Does this look right?".
const WHENEVER =
  /,?\s*\b(?:when(?:ever)? (?:it suits you|you can|you like|you have (?:a moment|time))|at some point)[.!]*$/i;
export function isSaidIn(asked, told) {
  const words = (asked ?? "").replace(WHENEVER, "");
  return (
    wordsOf(words).length >= 5 &&
    told
      .flatMap((text) => (text ?? "").split(/[.!?;\n]+(?:\s|$)/))
      .some((one) => sameQuestion(one.replace(WHENEVER, ""), words))
  );
}
// Whether `told` is what `asked` asks, or asks it as a heading does once it's settled: "How does a question look?" is then
// "How a question looks". Every other word is the same and in the same place.
export function sameOnceTold(asked, told) {
  if (sameQuestion(asked, told)) return true;
  const words = allOf(asked).split(" "),
    at = words.findIndex((word) => word === "do" || word === "does"),
    now = allOf(told).split(" ");
  if (at < 0) return false;
  const [helper] = words.splice(at, 1),
    others = words.flatMap((word, i) => (word === now[i] ? [] : [[word, now[i]]]));
  if (words.length !== now.length || others.length !== (helper === "does" ? 1 : 0)) return false;
  return others.every(([word, one]) => one === `${word}s` || one === `${word}es`);
}
// An answer picked from the board's choices, as the doc keeps it: by its letter where that says the same
// there. Elsewhere one that went stays as its words, and one that didn't is asked again.
export function inDoc(answer, from, to) {
  if (!answer.pick || sameChoice(answer.pick, from, to)) return answer;
  return {
    ...answer,
    pick: null,
    ...(answer.sent && { words: says(from, answer.pick) || `${answer.pick} on HQ's board` }),
  };
}

// What goes to the session: "20c 21a", as a reply typed in chat would, then each note. A name is
// in quotes, since a message that starts with a slash would be a command. A question's `says` is the
// picked choice in words, where its letter alone could be read as another. `title` is the doc's,
// or null when the questions aren't all from one.
export function answerText(title, questions, said, where = "in Docs") {
  const of = (q) => q.id ?? `"${q.title}"`,
    picked = questions.filter((q) => said[q.key]?.pick),
    noted = questions.filter((q) => said[q.key]?.note?.trim());
  const picks = picked
    .map(
      (q) => `${q.id ? `${q.id}${said[q.key].pick}` : `${of(q)} ${said[q.key].pick}`}${q.says ? ` (${q.says})` : ""}`,
    )
    .join(picked.every((q) => q.id) ? " " : "\n");
  const notes = noted.map(
    (q) => `${of(q)}: ${said[q.key].note.trim().split(/\r?\n/).join("\n    ")}${q.did ? ` (${q.did})` : ""}`,
  );
  return `${[picks, ...notes].filter(Boolean).join("\n")}\n\nAnswered ${where}${title ? `, on "${title}"` : ""}.`;
}
