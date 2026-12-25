// The code that says what's read from a doc, and how it's saved. What it worked out before one of these changed doesn't count.
// saved-docs.test.mjs fails when one is missing. Docs reads these files as they're installed (saved-docs.js), so bundle-mods.mjs, which
// puts the rest of the code in one file, leaves them beside it.
export const READERS = [
  "docs.js",
  "about.js",
  "tldr.js",
  "questions.js",
  "reads.js",
  "saved-docs.js",
  "shared/markdown.js",
  "shared/quotes.js",
  "shared/questions.js",
  "shared/answer-text.js",
  "shared/custom.js",
  "shared/decision.js",
  "shared/docs-page.js",
  "shared/format.js",
];
