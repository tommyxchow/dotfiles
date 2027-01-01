// What shipped, for every place that counts or lists it: HQ's row and its card in the sidebar, Home's list and its count
// for today, and the parade. One list for all of them, so no two can disagree.

import { dayOf } from "./activity.js";
import { capital } from "./decision.js";
import { writtenAs } from "./titles.js";

// Without how many more changes came along, which its card and its story list.
export const shippedAs = ({ title }) => title.replace(/, and \d+ more changes?$/, "");

// "feat(inbox): show what you decided" is about the Inbox. A commit's subject says what changed in plain words, where what a
// session closed with is often only "CI passed for 8331a6ef".
const SUBJECT = /^[a-z]+(?:\(([^)]+)\))?!?: (.+)$/s;
export const areaName = (area) => writtenAs(area) ?? capital(area);
export function changeOf({ change, title, repo = null }) {
  const [, area, words] = SUBJECT.exec(change ?? "") ?? [];
  return { area: areaName(area ?? repo ?? ""), words: capital(words ?? (change || title)) };
}

// Each thing once, the newest first, as { entry, area, words }, and no more than `most`. Two sessions can close on one commit,
// and the same words in another repo are another change.
export const changeKey = ({ repo }, { area, words }) => [repo, area, words].join("\n");
export function shippedIn(entries, most = Infinity) {
  const seen = new Set(),
    rows = [];
  for (const entry of entries) {
    if (rows.length === most) break;
    if (entry.kind !== "shipped") continue;
    const said = { entry, ...changeOf(entry) },
      key = changeKey(entry, said);
    if (!seen.has(key)) {
      seen.add(key);
      rows.push(said);
    }
  }
  return rows;
}
// What `work(entries, day)` gives, kept until the log has another list of entries or it's another day. Home asks at each draw, and going
// through a week of them took 12ms of it.
export function keptForDay(work) {
  const kept = new WeakMap();
  return (entries, now = Date.now()) => {
    const day = dayOf(now),
      was = kept.get(entries);
    if (was?.day === day) return was.is;
    const is = work(entries, day);
    kept.set(entries, { day, is });
    return is;
  };
}
// Those of the day `now` is in.
export const shippedOn = keptForDay((entries, day) =>
  shippedIn(entries.filter(({ kind, at }) => kind === "shipped" && dayOf(at) === day)),
);
