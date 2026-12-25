// The walk through every question that needs you, one at a time: its order, where you are in it, and what comes next. The Inbox starts
// it (tc-side/inbox.js) and the Docs page shows each question (tc-docs/main.js). Everything here is plain data, `asks` being what the
// sidebar shares of its questions (TO_SEND in home-data.js).

import { slash } from "./docs-open.js";

export const TOUR_FROM = 3; // With fewer, the list is as quick.

// Whether a question still wants an answer from you: none has gone, and it's neither live already nor set aside (at-rest.js). One you picked
// for and didn't send is still open, and comes up with your pick on it.
export const isOpen = (ask) => !ask.sent && !ask.busy && !ask.live && !ask.aside;

// Quick ones first: those with nothing to look at, and of those the ones a stopped session waits on. A doc's questions stay together, so
// a doc with a picture in any of them counts as one to look at. What's equal keeps the Inbox's order.
export function tourOf(asks) {
  const parts = new Map();
  for (const ask of asks.filter(isOpen)) {
    const of = ask.path ? slash(ask.path) : ask.id;
    parts.set(of, [...(parts.get(of) ?? []), ask]);
  }
  const rank = (part) => (part.some((ask) => ask.picture) ? 2 : 0) + (part.some((ask) => ask.stopped) ? 0 : 1);
  return [...parts.values()].sort((a, b) => rank(a) - rank(b)).flat();
}

// A walk is { left, done, skipped }, each a list of ids. The first of `left` is the one that's up.
export const walkFrom = (asks) => ({ left: tourOf(asks).map(({ id }) => id), done: [], skipped: [] });
export const walkAt = ({ left, done }) => ({
  at: left[0] ?? null,
  nth: done.length + 1,
  of: done.length + left.length,
});

// What the bar says of it.
export const saysPlace = ({ nth, of }) => `${nth} of ${of}`;

// The walk as things are now. One answered elsewhere is done, except the one that's up, which goes when you go on, and one asked since is last.
export function walkNow(walk, asks) {
  const open = tourOf(asks).map(({ id }) => id),
    [at] = walk.left,
    left = walk.left.filter((id) => id === at || open.includes(id));
  return {
    ...walk,
    left: [...left, ...open.filter((id) => !left.includes(id) && !walk.done.includes(id))],
    done: [...walk.done, ...walk.left.filter((id) => !left.includes(id))],
  };
}
// On from the one that's up, which `skip` puts at the end. Skipped again there, it's left in the Inbox, so a walk always ends.
export function walkOn(walk, asks, { skip = false } = {}) {
  const now = walkNow(walk, asks),
    [at, ...rest] = now.left,
    again = skip && !now.skipped.includes(at) && rest.length > 0;
  return {
    left: [...rest, ...(again ? [at] : [])],
    done: [...now.done, ...(again ? [] : [at])],
    skipped: again ? [...now.skipped, at] : now.skipped,
  };
}
// On from one that was dealt with elsewhere, with what else its doc asks before the rest, since you're there.
export function walkPast(walk, asks, doc) {
  const next = walkOn(walk, asks),
    here = next.left.find((id) => !next.skipped.includes(id) && asks.some((ask) => ask.id === id && ask.doc === doc));
  return doc && here ? { ...next, left: [here, ...next.left.filter((id) => id !== here)] } : next;
}
// One whose answer didn't go after all is asked again, last, by the id it has now.
export const walkBack = (walk, was, id = was) => ({
  ...walk,
  left: [...walk.left.filter((one) => one !== id), id],
  done: walk.done.filter((one) => one !== was),
});

// ---- the questions it goes by, as the sidebar tells them again and again

// Whether it's the same question, whatever its id is now.
export const isSame = (was, ask) =>
  was.doc && ask.doc
    ? was.doc === ask.doc && (was.key === ask.key || (was.number != null && String(was.number) === String(ask.number)))
    : was.number != null &&
      String(was.number) === String(ask.number) &&
      was.to?.address === ask.to?.address &&
      slash(was.path ?? "") === slash(ask.path ?? "");
// What's asked now, `was` being what was before. HQ's own go from the Inbox while it's closed or restarts, which answers none of them, so
// they stay as they were until it's back.
export const stillAsked = (was, { asks, hq = true }) =>
  hq
    ? asks
    : [...asks, ...was.filter((one) => one.onBoard && !asks.some((ask) => ask.id === one.id || isSame(one, ask)))];
// The walk with the ids they have now: a question's has its words in it, and changes as HQ rewords its line or takes up a doc's.
export function walkAlong(walk, was, asks) {
  const now = new Map();
  for (const id of walk.left) {
    const one = !asks.some((ask) => ask.id === id) && was.find((ask) => ask.id === id),
      next = one && isOpen(one) && asks.find((ask) => isSame(one, ask) && !was.some((old) => old.id === ask.id));
    if (next) now.set(id, next.id);
  }
  if (!now.size) return walk;
  const named = (ids) => ids.map((id) => now.get(id) ?? id);
  return { ...walk, left: named(walk.left), skipped: named(walk.skipped) };
}

// What its two ways past a question do, for their tooltips.
export const SKIP_TIP = "Asks it again at the end";
export const ASIDE_TIP = {
  title: "Back tomorrow",
  lesson: { name: "set-aside", under: "Or sooner, when its session has news" },
};
