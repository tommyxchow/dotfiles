// Which of the day's changes came of something you asked for, for the two places that put your requests first: Home's "Finished today"
// (tc-docs/asked-landed.js) and the card on "N shipped today" in the sidebar (tc-side/shipped-card.js). One rule, so what one says you asked for,
// the other never lists as something you didn't.
//
// To change it: `landedOn` is which of them that is, by who did it and when, or by its words where the request names nobody.

import { flat } from "./decision.js";
import { changeKey, changeOf, keptForDay, shippedOn } from "./shipped.js";
import { liveAt, shipFor } from "./stories.js";
import { askGroup } from "./today.js";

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
const plain = (words) => flat(words).toLowerCase();
// The day's requests, each with the change it came out as or null, and the changes that are nobody's, as rows of `shippedOn`.
// Only a request that's under Finished today itself takes one, so nothing goes missing, and one that went live with it or before: what a session ships
// long after is another thing.
export function landedOn(entries, asks, now = Date.now()) {
  const by = shipsBy(entries, now),
    rows = shippedOn(entries, now),
    known = new Map(); // Each row by its change and by its words, since Home asks at each draw.
  const know = (key, row) => known.set(key, [...(known.get(key) ?? []), row]);
  for (const row of rows) {
    know(`change ${changeKey(row.entry, row)}`, row);
    for (const words of new Set([row.entry.title, row.words].map(plain))) know(`words ${words}`, row);
  }
  const asked = asks
    .filter((ask) => askGroup(ask, now) === "today")
    .map((ask) => {
      const ship = shipFor(
        ask,
        (by.get(ask.by) ?? []).filter((entry) => liveAt(entry) <= ask.went + HOUR),
      );
      const its = [
        ...((ship && known.get(`change ${changeKey(ship, changeOf(ship))}`)) || []),
        ...(known.get(`words ${plain(ask.title)}`) ?? []),
      ];
      return { ask, ship: ship ?? its[0]?.entry ?? null, its };
    });
  const taken = new Set(asked.flatMap(({ its }) => its));
  return { asked, alone: rows.filter((row) => !taken.has(row)) };
}
