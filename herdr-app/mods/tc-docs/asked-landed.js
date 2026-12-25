// What went live today that nobody asked for, beside your requests in the list and on the board, so the day is in one place. What came of a request
// is that request there and isn't said again.
//
// To change it: `aloneIn` is which of them that is, by who did it and when, or by its words where the request names nobody.

import { flat } from "./shared/decision.js";
import { changeKey, changeOf, keptForDay, shippedOn } from "./shared/shipped.js";
import { liveAt, shipFor } from "./shared/stories.js";
import { askGroup } from "./shared/today.js";

const DAY = 86_400_000,
  HOUR = 3_600_000;
// What each session shipped from the day before on, since a request is now and then marked live past midnight.
const shipsBy = keptForDay((entries, day) => {
  const from = new Date(`${day}T00:00`).getTime() - DAY;
  return Map.groupBy(
    entries.filter(({ kind, at }) => kind === "shipped" && at >= from),
    ({ by }) => by,
  );
});
// Only a request that's under Finished today itself takes one, so nothing goes missing, and one that went live with it or before: what a session ships
// long after is another thing.
export function aloneIn(entries, asks, now = Date.now()) {
  const by = shipsBy(entries, now),
    over = asks.filter((ask) => askGroup(ask, now) === "today"),
    asked = new Set(),
    said = new Set(over.map(({ title }) => flat(title).toLowerCase()));
  for (const ask of over) {
    const ship = shipFor(
      ask,
      (by.get(ask.by) ?? []).filter((entry) => liveAt(entry) <= ask.went + HOUR),
    );
    if (ship) asked.add(changeKey(ship, changeOf(ship)));
  }
  return shippedOn(entries, now).filter(
    ({ entry, area, words }) =>
      !asked.has(changeKey(entry, { area, words })) &&
      ![entry.title, words].some((words) => said.has(flat(words).toLowerCase())),
  );
}

// Those of the page, each shaped enough like a request to go in a group with them, with `ship` for what it is. While the pointer holds the requests still,
// so are these.
const beside = new WeakMap();
export function landedOf(view) {
  const asks = view.held.asks ?? view.requests;
  if (!view.held.asks || !beside.has(asks))
    beside.set(
      asks,
      aloneIn(view.log.entries, asks).map(({ entry, words }) => ({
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
