// What today came to, for every place that counts it: Home's headings, its Today and the line under its headline, and the sidebar.
// One count for all of them, so no two can disagree. shipped.js has the same for what shipped. No Herdr imports, so Node can test it.

import { dayOf } from "./activity.js";

const isOn = (now) => {
  const day = dayOf(now);
  return ({ at }) => dayOf(at) === day;
};
// Of the log's `decisions` (activity-view.js), those made on the day `now` is in: each question once, however often its answer was
// written down, and what was decided with no question. One sent back isn't decided yet.
export const decidedOn = (decisions, now = Date.now()) => decisions.filter((one) => !one.back).filter(isOn(now));

// The docs that were ready to read on that day, each once, however often its session handed it over.
export const docsOn = (entries, now = Date.now()) => [
  ...new Map(
    entries
      .filter(({ kind }) => kind === "read")
      .filter(isOn(now))
      .map((entry) => [entry.links?.find((link) => /\.md$/i.test(link)) ?? entry.id, entry]),
  ).values(),
];
