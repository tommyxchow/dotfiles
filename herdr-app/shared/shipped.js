// What shipped, for every place that counts or lists it: HQ's row and its card in the sidebar, Home's list and its count
// for today, and the parade. One list for all of them, so no two can disagree.

import { dayOf } from "./activity.js";
import { capital } from "./decision.js";

// "feat(inbox): show what you decided" is about the Inbox. A commit's subject says what changed in plain words, where what a
// session closed with is often only "CI passed for 8331a6ef".
const SUBJECT = /^[a-z]+(?:\(([^)]+)\))?!?: (.+)$/s;
// The ones a capital first letter gets wrong.
const AREAS = new Map(["UI", "CI", "HQ", "PR", "API", "CLI", "OpenCode"].map((name) => [name.toLowerCase(), name]));
export const areaName = (area) => AREAS.get(area) ?? capital(area);
export function changeOf({ change, title, repo }) {
  const [, area, words] = SUBJECT.exec(change ?? "") ?? [];
  return { area: areaName(area ?? repo ?? ""), words: capital(words ?? (change || title)) };
}

// Each thing once, the newest first, as { entry, area, words }, and no more than `most`. Two sessions can close on one commit,
// and the same words in another repo are another change.
export function shippedIn(entries, most = Infinity) {
  const seen = new Set(),
    rows = [];
  for (const entry of entries) {
    if (rows.length === most) break;
    if (entry.kind !== "shipped") continue;
    const said = { entry, ...changeOf(entry) },
      key = [entry.repo, said.area, said.words].join("\n");
    if (!seen.has(key)) {
      seen.add(key);
      rows.push(said);
    }
  }
  return rows;
}
// Those of the day `now` is in.
export const shippedOn = (entries, now = Date.now()) => {
  const day = dayOf(now);
  return shippedIn(entries.filter(({ kind, at }) => kind === "shipped" && dayOf(at) === day));
};
