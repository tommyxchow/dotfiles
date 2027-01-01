// What was decided for you, for Today and Activity: a question that's live already with the pick made, which you can still change. The sidebar
// has those in its list, but nothing says when one went live, and one goes from HQ's board after a week. So it writes down here when it first
// saw each, in shared state, which outlives Herdr. No Herdr imports past the state itself, so Node can test it.

import { sameQuestion } from "./answer-text.js";
import { read, write } from "./one-read.js";

// { all: { [its key]: { key, title, says, path, board, project, at, gone?, yours? } }, yours, day }: `says` is what was picked, `over` the
// other choices the same way, `board` its key on HQ's board for a
// press that opens it in the Inbox, `at` when it was first seen, or null for those there when this began, `yours` on one says you've answered it since, which keeps its
// day for when it's asked again, and `yours` beside them is how many you decided yourself on `day`.
const MADE = "tc.side.made";
// Has the sidebar open one of its questions, as { question: its key on HQ's board, at }.
export const SHOW = "tc.side.show";
const DAY_MS = 86_400_000,
  KEEP_MS = 9 * DAY_MS; // A week's view of Activity, and some.
const startOf = (now) => new Date(now).setHours(0, 0, 0, 0);

// By its number where it stands, since its words can change.
const keyOf = ({ id, path, project }) => [path ?? project ?? "", id].join("#");
// Its doc or its project can be known later than the question, or not be found for a moment, so those are another's only where both are known.
const isSame = (was, one) =>
  was.id === one.id &&
  ["path", "project"].every((where) => !was[where] || !one[where] || was[where] === one[where]) &&
  sameQuestion(was.title, one.title);
// `live` are those of now, `isYours(one)` whether you've answered one since, which makes it yours, `yours` how many you decided today, and `isWhole` whether
// `live` is all there is. It starts with a whole one only, or those that come in a moment later would all be from today.
export function keepMade(
  live,
  { isYours = /** @returns {boolean} */ (_one) => false, yours = 0, now = Date.now(), isWhole = true } = {},
) {
  const was = read(MADE),
    all = {};
  if (!was && !isWhole) return;
  for (const [key, { yours: _, ...one }] of Object.entries(was?.all ?? {}))
    if (!(now - (one.gone ?? now) > KEEP_MS))
      all[key] = { ...one, gone: one.gone ?? now, ...(isYours(one) && { yours: true }) };
  for (const one of live) {
    const key = keyOf(one),
      had = all[key] ?? Object.values(all).find((kept) => kept.gone && isSame(kept, one));
    if (had) delete all[had.key];
    all[key] = { at: had ? had.at : was ? now : null, ...one, key };
  }
  const made = { all, yours, day: startOf(now) };
  if (JSON.stringify(made) !== JSON.stringify(was ?? null)) write(MADE, made);
}
// Those of the day `now` is in, and from `since` on where that's earlier, the newest first, as { made, yours }, or null where the sidebar hasn't said.
export function madeOn(now = Date.now(), since = now) {
  const kept = read(MADE);
  if (!kept) return null;
  const from = startOf(now),
    to = new Date(now).setHours(24, 0, 0, 0);
  return {
    made: Object.values(kept.all)
      .filter(({ at, yours }) => !yours && at !== null && at >= Math.min(from, since) && at < to)
      .sort((a, b) => b.at - a.at || String(b.id).localeCompare(String(a.id), undefined, { numeric: true })),
    yours: kept.day === from ? kept.yours : 0,
  };
}
