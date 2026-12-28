// Whether a doc is for looking and comparing more than for reading: pictures and wide tables one after another with a few words
// between them. Only then do those take the pane by themselves (`spreads` in main.js), and when it's close they don't, since
// a page whose pictures should have been wide is still easy to read, and a long read around wide ones isn't.

import { wordCount } from "./shared/markdown.js";
import { TEXT_WIDTH, blockBox } from "./shared/page.js";

// Settled by opening each doc near the line both ways, out of the 285 there were on 2026-12-24.
const LEAST = 3, // How many it takes, of pictures and tables that don't fit the text's width.
  WORDS = 180, // The most words for each of them,
  STRETCH = 1200, // and the most in a row without one, about five minutes of reading.
  TABLES = 32; // How many tables are measured. The most any had on 2026-12-27 was 24.

const ROOM = { column: TEXT_WIDTH, past: 10_000 };
// Whether `shown`, a set of blocks, has only a few words for each of them, and between them.
function mostly(shown, blocks) {
  let words = 0,
    since = 0;
  if (shown.size < LEAST) return false;
  for (const block of blocks) {
    if (shown.has(block)) {
      since = 0;
      continue;
    }
    const count = wordCount(block.text ?? "");
    words += count;
    since += count;
    if (since > STRETCH || words > shown.size * WORDS) return false;
  }
  return true;
}
// It's asked in a doc's first draw, which has about 50ms for everything. So tables, which are slow to measure, are all taken for wide
// ones at first, and are measured only in a doc that passes with them. One that fits the text's width is text like the rest. Past TABLES,
// the rest are taken to be as most of those were, so a doc of a hundred tables takes no longer than that.
export function forLooking(blocks) {
  const shown = new Set(blocks.filter(({ kind }) => kind === "image" || kind === "table"));
  if (!mostly(shown, blocks)) return false;
  for (const block of shown) if (block.chart) shown.delete(block);
  const tables = [...shown].filter(({ kind }) => kind === "table"),
    fit = tables.slice(0, TABLES).filter((table) => blockBox(table, ROOM).wide <= TEXT_WIDTH);
  if (2 * fit.length > TABLES) fit.push(...tables.slice(TABLES));
  for (const table of fit) shown.delete(table);
  return mostly(shown, blocks);
}
