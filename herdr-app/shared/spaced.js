// Facts that share a line, like a model, its effort and its program. They're set apart by weight, shade and space, never by a dot or another mark
// (ui.md): a mark is one more thing to read, and says nothing of which fact matters. This half is only words, so scripts outside the window can
// read it too, and facts-line.js draws them.

// What stands between them in words that are drawn, measured and cut as one. It's as wide as the letters are high.
export const FACT_SPACE = "\u2003";
export const FACT_GAP = 8; // And between two that are drawn on their own.
export const spaced = (...facts) => facts.filter(Boolean).join(FACT_SPACE);
