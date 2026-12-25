// Which project the log had each doc under, by the links its entries gave. A page has it made as its log is read (activity-page.js), since
// for a week of the log it takes 10ms, and a draw paid that after each update and each line an agent added.

import { home } from "herdr";

export const docPath = (path) =>
  path
    .replace(/^~(?=[\\/])/, home())
    .replaceAll("\\", "/")
    .replace(/#.*$/, "")
    .toLowerCase();

const known = new WeakMap(), // By the log's entries, which are the very same list for every page.
  A_STEP = 50; // Entries, before it looks at the time.
function* reading(entries) {
  const of = new Map();
  for (const [i, { repo, links = [] }] of entries.entries()) {
    if (repo) for (const link of links) of.set(docPath(link), repo);
    if (i % A_STEP === A_STEP - 1) yield;
  }
  known.set(entries, of);
}

// As { entries, of }, in steps for `inSlices`.
export function* loggedBy(entries) {
  if (!known.has(entries)) yield* reading(entries);
  return { entries, of: known.get(entries) };
}
// The same at once. `made` is what a page has of it, maybe from the copy before it, and of entries the log has moved on from it's no use.
export function loggedIn(entries, made) {
  if (made?.entries === entries) return made.of;
  if (!known.has(entries)) for (const _ of reading(entries));
  return known.get(entries);
}
