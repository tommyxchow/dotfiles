// Which rows Activity has on Home and in the sidebar: one for each piece of work. The Inbox has what you decided.

import { dayOf } from "./activity.js";
import { count } from "./format.js";
import { isNews } from "./new-since.js";
import { restSays, storiesSoon, troubleIn } from "./stories.js";
import { fitting, lengthsOf } from "./short-title.js";

export const RECENT_STORIES = 7;
// Start with the newest two days. On quiet days reach back as far as the preview needs.
// `places` are what says a project, { projectOf, askIn }, of an entry and of a request.
export async function tellDay({ entries, asks }, places, cx, first) {
  // By what was done, since a day of only answers can come long after it. Those are left out of the stories too, or a session's row would have the
  // icon and the time of what you decided in it.
  const newest = entries.find(isNews);
  if (!newest) return [];
  const since = new Date(newest.at);
  since.setHours(-24, 0, 0, 0);
  const work = new Set();
  for (const entry of entries) {
    if (!isNews(entry)) continue;
    if (entry.at < since.getTime()) since.setTime(new Date(entry.at).setHours(0, 0, 0, 0));
    // Separate projects and HQ entries can give a session more than one story.
    work.add(`${dayOf(entry.at)}/${entry.by}`);
    if (work.size >= RECENT_STORIES) break;
  }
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
// work. Earlier stories fill the preview up to `fill`, never the list behind Show more.
export function dayRows(stories, { now = Date.now(), fill = 0, most = Infinity } = {}) {
  const day = dayOf(now),
    rows = [];
  // storiesBy gives newest first. Home only needs the first few, even on a day with hundreds of stories.
  for (const story of stories) {
    if (!story.entries.length || story.day > day) continue;
    if (rows.length >= most || (story.day < day && rows.length >= fill)) break;
    rows.push(rowOf(story));
  }
  return rows;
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
