// What tc-docs and tc-side's To answer section agree on.

// Where the Docs page's docs are, under the home folder. Only the top level of each: the
// folders inside hold screenshots and scratch files.
export const DOC_FOLDERS = [".claude/plans", "Developer/dotfiles/docs"];

// Herdr's shared state under this key lists the docs that need the person, newest first, as
// { path, title, ask, at }. The Docs sidebar row keeps it current.
export const NEEDS_DOCS = "tc.docs.needs";
