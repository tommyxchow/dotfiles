// Which rows Activity has in the sidebar, and what each says: the day's stories as the Activity page tells them (shared/stories.js), one
// for each piece of work. What you decided isn't among them, since the Inbox has it. sections.js draws them. It calls nothing of Herdr's, so Node can test it.

import { dayOf } from "./shared/activity.js";
import { count } from "./shared/format.js";
import { isNews } from "./shared/new-since.js";
import { restSays, storiesSoon, troubleIn } from "./shared/stories.js";
import { fitting, lengthsOf } from "./shared/short-title.js";

// The stories of the newest day that has any and of the one before it, worked out as the log is read. The rest is the page's.
// `places` are what says a project, { projectOf, askIn }, of an entry and of a request.
export async function tellDay({ entries, asks }, places, cx, first) {
  // By what was done, since a day of only answers can come long after it. Those are left out of the stories too, or a session's row would have the
  // icon and the time of what you decided in it.
  const newest = entries.find(isNews);
  if (!newest) return [];
  const since = new Date(newest.at);
  since.setHours(-24, 0, 0, 0);
  const isLate = (at) => at >= since.getTime(),
    { stories } = await storiesSoon(
      {
        entries: entries.filter(({ at }) => isLate(at)),
        asks: asks.filter(({ went }) => isLate(went)),
        decisions: [],
        since: since.getTime(),
        ...places,
      },
      cx,
      first,
    );
  return stories;
}

// Each row as { key, at, kind, title, entry, more }, `title` only where that isn't the entry's own: `entry` is the one its card and a press on it open, `more` the others of the same
// work. With nothing yet today there are the `before` last ones from before it.
export function dayRows(stories, { now = Date.now(), before = 0 } = {}) {
  const day = dayOf(now),
    done = stories.filter((one) => one.entries.length),
    today = done.filter((one) => one.day === day);
  return (today.length ? today : done.slice(0, before)).map(rowOf).sort((a, b) => b.at - a.at);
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
  };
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
