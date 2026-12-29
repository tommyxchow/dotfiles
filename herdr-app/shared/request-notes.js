// What you typed with a request's buttons ("I've done it", "Not now", "Not needed") and what you pressed, from the press until it's certain what
// came of it. Nothing of how it looks is here, that's in request-words.js. This is the only place that has your words, and each change of them is
// one write that comes before anything else. A press takes along only the words its own open box showed (`goWith` in request-words.js, which alone
// says so), and is nowhere but here until its Undo is over. So an Undo takes away that one record and gives the words back, with no save to
// take back, and a reload or a restart finds the press still waiting.
//
// Words go from here in three ways only: you empty the box, the log has them beside "I've done it" (`isSaved`), or they got to whoever they're
// for (`isOver`, from tc-side/did.js). A draft whose request has no box any more stays, for good.

import { read, write } from "./one-read.js";
import { UNDO_MS } from "./undo-time.js";

const WORDS = "tc.asks.words"; // { drafts, pressed }, below. Shared state, which a restart keeps.

// `drafts` is one for each request, for the Inbox and Home alike, by its number: { words, at }.
// `pressed` is what isn't over yet, the oldest first: { id, number, title, by, ask, as, words, at, until }, `ask` being it as it stood, `as` "did",
// "dropped", "done" or "later", and `until` when its Undo is over. Then it has
// - `saving`, since when it's being saved, and `tries`, how often that was begun. From there on nothing takes it back. `again` is when it's
//   tried the next time, where nobody can tell yet whether the last one got there;
// - `out`, once that's done and what you typed with "Not now" or "Not needed" still has to go, and `began`, once it's on its way.
const all = () => ({ drafts: {}, pressed: [], ...read(WORDS) });
const keep = (change) => write(WORDS, { ...all(), ...change });
const change = (id, its) => keep({ pressed: all().pressed.map((one) => (one.id === id ? { ...one, ...its } : one)) });
const without = (drafts, number) => Object.entries(drafts).filter(([its]) => its !== String(number));
const withDraft = (drafts, number, words, at) =>
  Object.fromEntries([...without(drafts, number), ...(words.trim() ? [[number, { words, at }]] : [])]);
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
// Ideas and changes of order stay on Home, even while the Inbox sends everything else.
export const isPlan = ({ as }) => ["start", "skip", "first", "reset"].includes(as);
// The one on this request that isn't saved yet.
export const openOn = (number) => pressed().find((one) => one.number === number && !one.out) ?? null;
// `words` are the draft where it goes along, or none. Another press while the first can still be taken back goes in its place, as if you had
// pressed Undo in between: the words of the first are a draft again. Null while the first is being saved.
export function press(ask, as, words = "", now = Date.now()) {
  const { drafts, pressed } = all(),
    { number, title, by } = ask,
    was = openOn(number);
  if (was?.saving) return null;
  const left = words ? withDraft(drafts, number, "", now) : drafts,
    { before: _, ...its } = ask,
    one = {
      id: `${now}-${Math.random().toString(36).slice(2, 10)}`,
      number,
      title,
      by,
      ask: its,
      as,
      words,
      at: now,
      until: now + UNDO_MS,
    };
  keep({
    drafts: was ? givenBack(left, was, now) : left,
    pressed: [...pressed.filter(({ id }) => id !== was?.id), one],
  });
  return one;
}
// Gives whether it could be: not once it's being saved, or once its words are on their way.
export function takeBack(id, now = Date.now()) {
  const its = pressed().find((one) => one.id === id);
  if (!its || its.saving || its.began) return false;
  comesBack(id, now);
  return true;
}
// Its words are a draft again.
export function comesBack(id, now = Date.now()) {
  const { drafts, pressed } = all(),
    its = pressed.find((one) => one.id === id);
  if (its) keep({ drafts: givenBack(drafts, its, now), pressed: pressed.filter((one) => one !== its) });
}
// As those that wait are to go right away.
export function hurry(now = Date.now()) {
  const waits = (one) => !isPlan(one) && !one.saving && !one.out && one.until > now;
  if (pressed().some(waits)) keep({ pressed: pressed().map((one) => (waits(one) ? { ...one, until: now } : one)) });
}
// As a save of it begins, and what it is from then on.
export function saves(id, now = Date.now()) {
  change(id, { saving: now, again: undefined, tries: (pressed().find((one) => one.id === id)?.tries ?? 0) + 1 });
  return pressed().find((one) => one.id === id);
}
export const savesAgain = (id, again) => change(id, { again });
// Once it's where it belongs. The log has the words of "I've done it" too, which go with its check, and the others still have to go.
export function isSaved(id) {
  const its = pressed().find((one) => one.id === id);
  if (!its) return;
  if (!its.words || its.as === "did") return isOver(id);
  const { ask: _, saving: _saving, again: _again, ...rest } = its;
  keep({ pressed: pressed().map((one) => (one.id === id ? { ...rest, out: true } : one)) });
}

// The words on their way with "Not now" and "Not needed".
export const notesOut = () => pressed().filter(({ out }) => out);
export const begins = (id, began) => change(id, { began });
export const isOver = (id) => keep({ pressed: pressed().filter((one) => one.id !== id) });
