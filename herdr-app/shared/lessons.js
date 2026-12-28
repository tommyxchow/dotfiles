// What a tooltip teaches, and when it stops. A drawing or a line on how something works is worth reading once or twice, and after that it's in
// the way each time the pointer rests there. So a tooltip keeps that part apart from its name and keys, as its `lesson`:
//
//   { title: "Edit", lesson: { name: "file-edit", under: "Or double-click the code" } }
//
// It shows until you've read it or pressed that button `ENOUGH` times in all. Then only the name, keys and current facts show. To read it
// again, keep the pointer where it is: it comes back after `AGAIN` (tip.js). `name` is what the count is kept by, on this computer and between
// restarts, so the same button in two panels has one count. Reword a lesson freely, and give it a new name where it teaches something new.
//
// A lesson is what stays true at every press: how to use it, or what it never does. Why a button is off, what a press would send, or a file's
// folder is news each time, so it's no lesson and goes in `under`.

import { tellKept, toldKept } from "./tell.js";

export const LESSONS = "tc.lessons";
export const ENOUGH = 2;
export const READ_MS = 1500; // From when the full tooltip opens, not when the pointer arrives.
export const AGAIN = 2400; // In ms, once the short one shows: about three seconds of rest in all, which no press on its way through takes.

// The same line in two panels, so it's one lesson: a press on either is a press on both.
export const PICKS_WAIT = { name: "picks-wait", under: "Nothing goes out until you press Send" };

const uses = () => toldKept(LESSONS) ?? {};
export const isLearned = ({ name }) => (uses()[name] ?? 0) >= ENOUGH;
// A read or a press. Past enough there's nothing more to count, so nothing more is written.
export function used(lesson) {
  if (!isLearned(lesson)) tellKept(LESSONS, { ...uses(), [lesson.name]: (uses()[lesson.name] ?? 0) + 1 });
}

// The words to show, as tip-face.js takes them: with the lesson in them, or without. One that has only a lesson has nothing to show without it.
export function taught(words, whole) {
  const { lesson, ...rest } = words ?? {};
  if (!lesson) return words;
  if (!whole) return rest.title ? rest : null;
  const under = [rest.under, lesson.under].flat().filter(Boolean);
  return rest.title
    ? { ...rest, under, picture: lesson.picture }
    : { ...rest, title: under[0], under: under.slice(1), picture: lesson.picture };
}
