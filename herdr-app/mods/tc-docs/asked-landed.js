// What went live today that nobody asked for, beside your requests in the list and on the board, so the day is in one place. What came of a request
// is that request there and isn't said again.
// Which of them that is comes from shared/landed.js.

import { landedOn } from "./shared/landed.js";

// Those of the page, each shaped enough like a request to go in a group with them, with `ship` for what it is. While the pointer holds the requests still,
// so are these.
const beside = new WeakMap();
export function landedOf(view) {
  const asks = view.held.asks ?? view.requests;
  if (!view.held.asks || !beside.has(asks))
    beside.set(
      asks,
      landedOn(view.log.entries, asks).alone.map(({ entry, words }) => ({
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
    );
  return beside.get(asks);
}
