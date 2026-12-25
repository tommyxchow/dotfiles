// What you typed with a request's buttons ("I've done it", "Not now", "Not needed") and what you pressed, from the press until it's certain what
// came of it. Nothing of how it looks is here, that's in request-words.js. This is the only place that has your words, and each change of them is
// one write that comes before anything else: a press takes the draft along, and an Undo gives it back, before either is saved. So a reload, a
// restart or a save nobody heard the end of finds them here.
//
// Words go from here in three ways only: you empty the box, the log has them beside "I've done it" (`isSaved`), or they got to whoever they're
// for (tc-side/did.js). A save that failed, or that nobody heard the end of, can have got there all the same, so the log is asked (asked-settled.js).

import { read, write } from "./one-read.js";

const WORDS = "tc.asks.words", // { drafts, pressed }, below. Shared state, which a restart keeps.
  READ_MS = 30_000, // By then every list has read the log again since something was saved, on a full PC too.
  MOST = 40; // A draft you never send is only let go for newer ones.

// `drafts` is one for each request, for the Inbox and Home alike, by its number: { words, at }.
// `pressed` is what isn't over yet, the oldest first: { id, number, title, by, as, words, at }, `as` being "did", "dropped", "done" or "later", with
// - `saving`, since when it's being saved, until the log has it. "Not now" has none, since it holds whatever the log says;
// - `began`, once its words are on their way to a session.
// An Undo is one too, with `as` "back" and `of`, what it takes back. It stays a while after it was `saved`, for the lists that read the log late.
const all = () => ({ drafts: {}, pressed: [], ...read(WORDS) });
const keep = (change) => write(WORDS, { ...all(), ...change });
const change = (id, its) => keep({ pressed: all().pressed.map((one) => (one.id === id ? { ...one, ...its } : one)) });
const without = (drafts, number) => Object.entries(drafts).filter(([its]) => its !== String(number));
const withDraft = (drafts, number, words, at) =>
  Object.fromEntries(
    words.trim()
      ? [
          ...without(drafts, number)
            .sort(([, a], [, b]) => a.at - b.at)
            .slice(1 - MOST),
          [number, { words, at }],
        ]
      : without(drafts, number),
  );
// With what's been typed there since after it.
const givenBack = (drafts, { number, words }, at) => {
  const had = drafts[number]?.words.trim() ?? "";
  return words && had !== words ? withDraft(drafts, number, had ? `${words}\n${had}` : words, at) : drafts;
};

export const draftOf = (number) => all().drafts[number]?.words ?? "";
export function keepDraft(number, words, now = Date.now()) {
  if (words !== draftOf(number)) keep({ drafts: withDraft(all().drafts, number, words, now) });
}

export const pressed = () => all().pressed;
export const press = (id, { number, title, by }, as, words, at = Date.now()) => {
  const { drafts, pressed } = all();
  if (as === "later" && !words) return; // Only remembered here (request-do.js).
  keep({
    drafts: words ? withDraft(drafts, number, "", at) : drafts,
    pressed: [...pressed, { id, number, title, by, as, words, at, ...(as !== "later" && { saving: at }) }],
  });
};
// `was` is the press it takes back, which can be over already.
export const takeBack = (id, was, now = Date.now()) => {
  const { drafts, pressed } = all(),
    { number, title, by, as: of, at } = was;
  keep({
    drafts: givenBack(drafts, was, now),
    pressed: [
      ...pressed.filter((one) => one.id !== was.id),
      ...(of === "later" ? [] : [{ id, number, title, by, as: "back", of, words: "", at, saving: now }]),
    ],
  });
};
// As a save of it begins.
export const saves = (id, now = Date.now()) =>
  pressed().some((one) => one.id === id && one.saving) && change(id, { saving: now });
export const isOpen = (id) => pressed().some((one) => one.id === id && one.saving);
// Once the log has it. It has the words of "I've done it" too, and those of "Not needed" still have to go. An Undo before it that never got
// there has nothing left to take back, and would take back this one.
export const isSaved = (id, now = Date.now()) => {
  const { pressed } = all(),
    its = pressed.find((one) => one.id === id);
  if (!its || its.as === "later") return;
  const isDone = its.as !== "back" && !(its.as === "dropped" && its.words);
  keep({
    pressed: pressed.flatMap((one) =>
      one === its
        ? isDone
          ? []
          : [{ ...one, saving: null, ...(one.as === "back" && { saved: now }) }]
        : [one.as === "back" && one.number === its.number && one.saving ? { ...one, saving: null, saved: now } : one],
    ),
  });
};
// And once it's certain that the log doesn't.
export const comesBack = (id, now = Date.now()) => {
  const { drafts, pressed } = all(),
    its = pressed.find((one) => one.id === id);
  if (its) keep({ drafts: givenBack(drafts, its, now), pressed: pressed.filter((one) => one !== its) });
};

// The words on their way with "Not now" and "Not needed". Those of "I've done it" go with its check.
export const notesOut = () => pressed().filter(({ as, words, saving }) => words && as !== "did" && !saving);
export const begins = (id, began) => change(id, { began });
export const isOver = (id) => keep({ pressed: pressed().filter((one) => one.id !== id) });
// Whether nobody may hear yet of what you pressed on this request `at` that time: it isn't sure to be in the log, or you took it back.
export const isUnsure = (number, at) =>
  pressed().some((one) => one.number === number && (one.saving || (one.as === "back" && !(at > one.saved))));
// Lets go of each Undo that every list has seen by now.
export const forgetBacks = (now = Date.now()) => {
  const left = pressed().filter(({ saved }) => !saved || now - saved < READ_MS);
  if (left.length < pressed().length) keep({ pressed: left });
};
