// What today came to, for every place that counts it: Home's headings and the line under its headline, Activity, and the sidebar.
// One count for all of them, so no two can disagree. shipped.js has the same for what shipped. No Herdr imports, so Node can test it.

import { ASK_OPEN, waitsFor, wholeDoc } from "./activity.js";
import { shippedOn } from "./shipped.js";

// By when the day starts and ends, since writing out each one's date is slow in Herdr with a long log.
export const isOn = (now) => {
  const from = new Date(now).setHours(0, 0, 0, 0),
    to = new Date(now).setHours(24, 0, 0, 0);
  return ({ at }) => at >= from && at < to;
};
// Of the log's `decisions` (activity-view.js), those made on the day `now` is in: each question once, however often its answer was
// written down, and what was decided with no question. One sent back isn't decided yet.
export const decidedOn = (decisions, now = Date.now()) => decisions.filter((one) => !one.back).filter(isOn(now));

// When the day `now` is in starts. A draw asks for it once for each of a few hundred requests, all at one `now`, and a date is slow to make in Herdr.
let last = { now: NaN, from: NaN };
export function dayStart(now) {
  if (last.now !== now) last = { now, from: new Date(now).setHours(0, 0, 0, 0) };
  return last.from;
}
// Which group of Your requests one is in, on the day `now` is in, which starts at `from`.
export function askGroup(ask, now = Date.now(), from = dayStart(now)) {
  if (waitsFor(ask, now)) return "later";
  if (ASK_OPEN.includes(ask.stands)) return ask.stands;
  if (ask.went < from) return "earlier";
  return ask.stands === "answered" ? "answers" : "today";
}

// The docs that were ready to read on that day, each once, as its session handed it over last. `entries` are the newest first.
export function docsOn(entries, now = Date.now()) {
  const docs = new Map();
  for (const entry of entries.filter(({ kind }) => kind === "read").filter(isOn(now))) {
    const doc = entry.links?.map(wholeDoc).find((link) => /\.md$/i.test(link)) ?? entry.id;
    if (!docs.has(doc)) docs.set(doc, entry);
  }
  return [...docs.values()];
}

// All that day has in Activity, by its kind and each thing once, the newest first. `decisions` as decidedOn takes them.
export const kindsOn = (entries, decisions, now = Date.now()) => ({
  shipped: shippedOn(entries, now).map(({ entry }) => entry),
  decided: decidedOn(decisions, now),
  wrong: entries.filter(({ kind }) => kind === "wrong").filter(isOn(now)),
  read: docsOn(entries, now),
});
