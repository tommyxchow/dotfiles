// What went live today that nobody asked for, beside your requests in the list and on the board, so the day is in one place. What came of a request
// is that request there and isn't said again.
// Which of them that is comes from shared/landed.js.

import { landedOn } from "./shared/landed.js";
import { dayStart } from "./shared/today.js";

// Those of the page, each shaped enough like a request to go in a group with them, with `ship` for what it is. While the pointer holds the requests still,
// so are these.
const beside = new WeakMap();
// Your requests come as a new list at each draw, of the same requests, so the last answer holds until one of them, the log or the day is another.
// Working it out again took a third of what the board needs for a draw (2026-12-26).
let kept = { entries: null, asks: [], day: NaN, those: [] };
const areSame = (a, b) => a.length === b.length && a.every((one, i) => one === b[i]);
export function landedOf(view) {
  const asks = view.held.asks ?? view.requests,
    { entries } = view.log;
  if (view.held.asks && beside.has(asks)) return beside.get(asks);
  const day = dayStart(Date.now());
  if (kept.entries !== entries || kept.day !== day || !areSame(kept.asks, asks))
    kept = {
      entries,
      asks: [...asks],
      day,
      those: landedOn(entries, asks).alone.map(({ entry, words }) => ({
        ship: entry,
        number: `ship-${entry.id}`,
        id: `ship-${entry.id}`,
        title: words,
        stands: "live",
        by: entry.by,
        links: [],
        asked: entry.at,
        at: entry.at,
        went: entry.at,
      })),
    };
  beside.set(asks, kept.those);
  return kept.those;
}
