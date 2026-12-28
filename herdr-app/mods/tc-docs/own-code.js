// The code that says what's read from a doc, and how it's saved. What it worked out before one of these changed doesn't count.
// saved-docs.test.mjs fails when one is missing. bundle-mods.mjs works out one name for all of it, TC_DOCS_CODE, and a panel that's many
// files reads them as they're installed.
export const READERS = [
  "docs.js",
  "chart-table.js",
  "about.js",
  "tldr.js",
  "questions.js",
  "reads.js",
  "saved-docs.js",
  "shared/markdown.js",
  "shared/chart-math.js",
  "shared/ship-times.js",
  "shared/quotes.js",
  "shared/questions.js",
  "shared/answer-text.js",
  "shared/by-text.js",
  "shared/custom.js",
  "shared/decision.js",
  "shared/doc-paths.js",
  "shared/docs-page.js",
  "shared/format.js",
  "shared/today-front.js",
  "shared/verdict.js",
];
// What those import that never changes what's read from a doc: it says what you answered, and brings code that isn't about docs along.
// With that and what opens a doc in the name, 11 of the 12 updates that changed it on 12/25 had only changed a color or a tooltip, and
// each had Docs read every doc again.
// Chart labels use the look and text widths only at draw time. Neither changes a saved table.
export const APART = ["shared/doc-answers.js", "shared/doc-comments.js", "shared/lines.js", "shared/look.js"];
