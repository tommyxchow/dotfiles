// The words a person had in front of them as they gave an answer, kept with it as `read`, so one that goes along to other words is never
// taken for an answer to those: HQ rewrites a line on its board, and a session its doc, while an answer waits to be sent.
//
// `read` is { hq, doc, under, shown }: HQ's line and the doc's question as they were, each { title, of } or null where that wasn't on
// screen, `under`, what the doc asked then even so, since HQ can say it in words of its own, and `shown`, the choices the letters stood for. It's taken at the key or the press, and nothing but that changes it.

import { alike, sameQuestion } from "./answer-text.js";

const choicesOf = (options) => (options ?? []).map((o) => `${o.letter} ${alike(o.label || o.why || "")}`).join("|");
export const asRead = ({ title, options }) => ({ title: title ?? "", of: choicesOf(options) });
export const isSameWords = (one, other) =>
  Boolean(one && other) && one.of === other.of && sameQuestion(one.title, other.title);
// What you read on a doc's own page.
export const readInDoc = (question) => {
  const doc = asRead(question);
  return { hq: null, doc, under: doc, shown: doc.of };
};
// Where that isn't known, so it isn't taken for an answer to anything.
export const readNothing = { hq: null, doc: null, under: null, shown: "" };
// Whether `letter` still stands for the choice it did.
const choice = (of, letter) => of?.split("|").find((one) => one.startsWith(`${letter} `));
export const isSamePick = ({ shown }, letter, options) =>
  !letter || choice(shown, letter) === choice(choicesOf(options), letter);

// What was read for an answer made of several, the one whose pick stands first: only what was on screen for all of them. Undefined for
// those from before this was kept.
export function readForAll(...answers) {
  const all = answers.filter((one) => one && !one.sent && (one.pick || one.note?.trim())),
    [first] = all;
  if (all.every(({ read }) => !read) || all.length === 1) return first?.read;
  const same = (which) =>
    all.every(({ read }) => isSameWords(read?.[which], first.read?.[which])) ? first.read[which] : null;
  const under = same("under");
  return {
    hq: all.some(({ read }) => read?.under) && !under ? null : same("hq"),
    doc: same("doc"),
    under,
    shown: (all.find(({ pick }) => pick) ?? first).read?.shown ?? "",
  };
}
