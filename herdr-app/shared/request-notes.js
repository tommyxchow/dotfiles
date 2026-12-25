// What you type along with the buttons of a request ("I've done it", "Not now", "Not needed"), and nothing of how it looks, which is in
// request-words.js. Until it's sent it's a draft, one for both the Inbox and Home, kept through a reload and a restart. The press saves it with
// the request (`--note`, bin/activity.mjs) and it goes to whoever asked, once the Undo is over (tc-side/did.js).

import { text } from "./activity.js";
import { read, write } from "./one-read.js";

const DRAFTS = "tc.asks.words", // By the request's number: { words, at }.
  NOTES = "tc.asks.notes", // On their way with "Not now" or "Not needed": { number, title, by, as, words, at, began, saving }. The other goes with its check.
  DEAD_MS = 25_000, // A save that began this long ago has ended (asked-settled.js).
  MOST = 40; // One you never send is only let go for newer ones.

export const draftOf = (number) => read(DRAFTS)?.[number]?.words ?? "";
export function keepDraft(number, words, now = Date.now()) {
  if (words === draftOf(number)) return;
  const others = Object.entries(read(DRAFTS) ?? {})
    .filter(([its]) => its !== String(number))
    .sort(([, a], [, b]) => a.at - b.at);
  write(DRAFTS, Object.fromEntries(words.trim() ? [...others.slice(1 - MOST), [number, { words, at: now }]] : others));
}

export const notesOut = () => read(NOTES) ?? [];
// `isSaving` until its press is in the log. Where nobody is left to hear that, the log says whether it goes (tc-side/did.js).
export const post = ({ number, title, by }, as, words, at = Date.now(), isSaving = false) =>
  write(NOTES, [
    ...notesOut().filter((note) => note.number !== number || note.at !== at),
    { number, title, by, as, words, at, ...(isSaving && { saving: Date.now() }) },
  ]);
// Only one that's still here: after a PC slept through its save it can have gone already.
export const isSaved = (number, words) =>
  write(
    NOTES,
    notesOut().map((note) =>
      note.number === number && note.words === words && note.saving ? { ...note, saving: undefined } : note,
    ),
  );
export const isSaving = ({ saving }, now = Date.now()) => Boolean(saving) && now - saving < DEAD_MS;
// Out of your hands now, so it's no draft, unless you've written something else since.
export const wentOut = (number, words) => isSame(draftOf(number), words) && keepDraft(number, "");
// The log cleans what it reads, like a tab, so words from there are compared as it has them.
export const isSame = (a, b) => text(a) === text(b);
export const begins = (its, began) =>
  write(
    NOTES,
    notesOut().map((note) => (note.at === its.at && note.number === its.number ? { ...note, began } : note)),
  );
// Once it got there, or was taken back.
export function unpost(is) {
  const left = notesOut().filter((note) => !is(note));
  if (left.length < notesOut().length) write(NOTES, left);
}
