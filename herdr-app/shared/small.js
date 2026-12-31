// How heavy a request was, in whatever lane: a small one is an answer to a question, or a chore that left nothing behind. It's one quiet line with what came of it, and
// from two of them on a day has one line for them all, so an hour of small things doesn't push the day's real work out of sight.
//
// One is small when it ended as `answered` or `done` with no more than SHORT to say, no link (a doc, a picture, a page), nothing to copy and nothing
// you had to do or pick for it. A chore's session wrote and shipped nothing either. What went live is never small: that's how `live` differs from `done`.

import { isHq } from "./decision.js";
import { sentences } from "./gist.js";
import { spaced } from "./spaced.js";

const SHORT = 200, // Letters of what came of it, about two sentences.
  LEAST = 2;

// The sessions that shipped or wrote something, once for each reading of the log, which can have thousands of entries. HQ has a hand in all, so its own say nothing.
const left = new WeakMap();
function leftBy(entries) {
  if (!left.has(entries))
    left.set(
      entries,
      new Set(
        entries
          .filter(({ kind, by }) => (kind === "shipped" || kind === "read") && !isHq(by))
          .map(({ by }) => by.toLowerCase()),
      ),
    );
  return left.get(entries);
}
export function isSmall(ask, entries) {
  const { stands, more = "", links = [], copy, steps, questions, ship, by } = ask;
  if (ship || (stands !== "answered" && stands !== "done")) return false;
  if (links.length || copy || steps?.length || questions?.length || more.length > SHORT) return false;
  return stands === "answered" || !leftBy(entries).has((by ?? "").toLowerCase());
}

// A day's rows with its small ones as one, { small, id, number, went }, after the others, or as they are with fewer than two.
export function foldedSmall(day, those, isIt) {
  const small = those.filter(isIt);
  if (small.length < LEAST) return those;
  const number = `small-${day}`;
  return [...those.filter((one) => !small.includes(one)), { small, id: number, number, went: small.at(-1).went }];
}
// What the one line says: "4 small things", and what they were.
export const smallSays = (list) => ({
  title: `${list.length} small things`,
  names: spaced(...list.map(({ title }) => title.replace(/[.\s]+$/, ""))),
});
// What came of one, in a line.
export const answerOf = ({ more }) => (more ? sentences(more)[0].replace(/\.$/, "") : "Done");
