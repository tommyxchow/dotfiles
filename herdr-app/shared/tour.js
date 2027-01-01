// The walk through every question that needs you, one at a time: its order, where you are in it, and what comes next. The Inbox starts
// it (tc-side/inbox.js) and the Docs page shows each question (tc-docs/main.js). Everything here is plain data, `asks` being what the
// sidebar shares of its questions (TO_SEND in home-data.js).

import { slash } from "./doc-paths.js";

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

// A walk is { left, done, skipped }, each a list of ids. The first of `left` is the one that's up. It can have `held`, the ones in a doc whose
// answer stays behind: each you skipped, with what it `says` so far, and each you set `aside`, until the sidebar says so itself. They have their
// doc and key too, since an id changes, and isn't known while Herdr starts.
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
const isHeld = (one, ask) => one.id === ask.id || (one.doc === ask.doc && one.key === ask.key);
// On from the one that's up, which `skip` puts at the end. Skipped again there, it's left in the Inbox, so a walk always ends. `aside` is for one
// you set aside, and `says` is your answer to it so far, if any.
export function walkOn(walk, asks, { skip = false, aside = false, says = null } = {}) {
  const now = walkNow(walk, asks),
    [at, ...rest] = now.left,
    again = skip && !now.skipped.includes(at) && rest.length > 0,
    { doc, key } = asks.find(({ id }) => id === at) ?? {},
    holds = (skip || aside) && doc ? [{ id: at, doc, key, says, aside }] : [];
  return {
    ...now,
    left: [...rest, ...(again ? [at] : [])],
    done: [...now.done, ...(again ? [] : [at])],
    skipped: again ? [...now.skipped, at] : now.skipped,
    ...((now.held || holds.length > 0) && { held: [...(now.held ?? []).filter(({ id }) => id !== at), ...holds] }),
  };
}
// Whether your answer to `ask` stays behind as you press Send in its doc, `says` being that answer. One you set aside never goes. One you
// skipped goes once it's up again, or with another answer than it had then, since you've been back to it.
export function staysBehind(walk, ask, says) {
  const held = walk.held?.find((one) => isHeld(one, ask));
  if (ask.aside || held?.aside) return true;
  if ((ask.id ?? held?.id) === walk.left[0]) return false;
  if (held) return held.says === says;
  // A walk from before it kept `held` has the ids alone, so while none is known any could be one you skipped.
  return ask.id ? walk.skipped.includes(ask.id) : !walk.held && walk.skipped.length > 0;
}
// On from one that was dealt with elsewhere, with what else its doc asks before the rest, since you're there.
export function walkPast(walk, asks, doc) {
  const next = walkOn(walk, asks),
    here = next.left.find((id) => !next.skipped.includes(id) && asks.some((ask) => ask.id === id && ask.doc === doc));
  return doc && here ? { ...next, left: [here, ...next.left.filter((id) => id !== here)] } : next;
}
// One whose answer didn't go after all is asked again, last, by the id it has now. You sent it, so it isn't one you skipped any more.
export const walkBack = (walk, was, id = was) => {
  const others = (ids) => ids.filter((one) => one !== was && one !== id);
  return {
    ...walk,
    left: [...others(walk.left), id],
    done: walk.done.filter((one) => one !== was),
    skipped: others(walk.skipped),
    ...(walk.held && { held: walk.held.filter((one) => one.id !== was && one.id !== id) }),
  };
};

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
  // Once it says itself that you set it aside, that's what counts, or one you take back would stay out.
  const held = walk.held
      ?.filter((one) => !(one.aside && asks.some((ask) => ask.aside && isHeld(one, ask))))
      .map((one) => {
        const ask = !asks.some(({ id }) => id === one.id) && asks.find((ask) => isHeld(one, ask));
        return ask ? { ...one, id: ask.id } : one;
      }),
    isSameHeld = !held || (held.length === walk.held.length && held.every((one, i) => one === walk.held[i]));
  if (!now.size && isSameHeld) return walk;
  const named = (ids) => ids.map((id) => now.get(id) ?? id);
  return { ...walk, left: named(walk.left), skipped: named(walk.skipped), ...(held && { held }) };
}

// What its two ways past a question do, for their tooltips.
export const SKIP_TIP = "Asks it again at the end";
export const ASIDE_TIP = {
  title: "Back tomorrow",
  lesson: { name: "set-aside", under: "Or sooner, when its session has news" },
};
