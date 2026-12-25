// Which rows Activity has in the sidebar, and what each says: the day's stories as the Activity page tells them (shared/stories.js), one
// for each piece of work, and all you decided as one row. sections.js draws them. It calls nothing of Herdr's, so Node can test it.

import { dayOf } from "./shared/activity.js";
import { count } from "./shared/format.js";
import { restSays, storiesSoon, troubleIn } from "./shared/stories.js";
import { fitting, lengthsOf } from "./shared/short-title.js";
import { decidedOn } from "./shared/today.js";

// The stories of the newest day that has any and of the one before it, worked out as the log is read. The rest is the page's.
export async function tellDay({ entries, asks, decisions }, projectOf, cx, first) {
  // By what was done, since a day of only answers can come long after it.
  const newest = entries.find(({ kind }) => kind !== "decided");
  if (!newest) return [];
  const since = new Date(newest.at);
  since.setHours(-24, 0, 0, 0);
  const isLate = (at) => at >= since.getTime(),
    { stories } = await storiesSoon(
      {
        entries: entries.filter(({ at }) => isLate(at)),
        asks: asks.filter(({ went }) => isLate(went)),
        decisions: decisions.filter(({ at }) => isLate(at)),
        since: since.getTime(),
        projectOf,
      },
      cx,
      first,
    );
  return stories;
}

// Each row as { key, at, kind, title, entry, more, many }, `title` only where that isn't the entry's own: `entry` is the one its card and a press on it open, `more` the others of the same
// work, and `many` how many things it stands for. The row for what you decided has `decided`, all of them. With nothing yet today there are the
// `before` last ones from before it.
export function dayRows(stories, decisions, { now = Date.now(), before = 0 } = {}) {
  const day = dayOf(now),
    decided = decidedOn(decisions, now),
    rows = stories.filter((one) => one.day === day && one.entries.length).map(rowOf);
  if (decided.length) rows.push(decidedRow(decided));
  if (rows.length) return rows.sort((a, b) => b.at - a.at);
  const last = stories
    .filter((one) => one.entries.length)
    .slice(0, before)
    .map(rowOf);
  // Your own answers fill up what's left, those sent back too, or a heading would stand over nothing.
  return [...last, ...decisions.slice(0, before - last.length).map((one) => decidedRow([one]))].sort(
    (a, b) => b.at - a.at,
  );
}
function rowOf(story) {
  const { at, kind, title, entries, asks } = story,
    entry = troubleIn(story) ?? entries.find((one) => one.kind === kind) ?? entries[0],
    says = asks.length && kind !== "wrong" ? title : ""; // Its own words say as much, and what went wrong is never what was asked.
  return {
    key: entry.id,
    at,
    kind,
    title: says,
    entry,
    more: entries.filter((one) => one !== entry),
    many: entries.length,
  };
}
function decidedRow(decided) {
  const [{ at, entries }] = decided,
    entry = entries.at(-1),
    row = { at, kind: "decided", decided, more: [], many: decided.length };
  // One by itself is that one.
  return decided.length > 1
    ? { ...row, key: "decided", title: `You decided ${decided.length} things`, entry: null }
    : { ...row, key: entry.id, title: "", entry };
}
// How much a row's work comes to, "3 changes": all of it, since "2 more" beside a title reads as rows that are hidden there.
// A run that failed on the way is in its card.
export function allSays(entries) {
  const changes = entries.filter(({ kind }) => kind === "shipped").length;
  return changes > 1 ? count(changes, "change") : "";
}
// And the others of it, over their list in the card: "2 more fixes".
export const moreSays = (more) =>
  restSays(more.map((entry) => ({ kind: entry.kind, entries: [entry], asks: [], decisions: [] })));
const sized = new WeakMap(); // A row's story title in every length, since a draw asks for it each time.
export function titleIn(entry, title, room) {
  if (sized.get(entry)?.title !== title) sized.set(entry, { title, all: lengthsOf({ kind: "shipped" }, title) });
  return fitting(sized.get(entry).all, room);
}
