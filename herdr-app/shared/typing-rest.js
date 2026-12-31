// When words you're typing are to be saved. Every mod draws again when shared state changes, so that's once the typing rests, and at the latest a moment after
// the first key that isn't saved yet: Herdr can close while you type on without a pause, and all since the last one was gone then.

export const LONGEST_MS = 2000; // As long as a comment's (doc-comments.js).

// For each key, with `was` what this gave for the one before: { typed, since }, where `typed` is 0 once they're saved.
export const typesOn = (was, now = Date.now()) => ({ typed: now, since: was.typed ? was.since : now });
export const isDue = ({ typed, since }, rested, now = Date.now()) =>
  typed > 0 && (now - typed >= rested || now - since >= LONGEST_MS);
